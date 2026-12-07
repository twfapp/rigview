// De 3D-viewport: render, camera's, selectie, verplaatsen, lichtbundels en live DMX.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { state, on, emit, getObj, getType, select, commit, selectedObjs, patchConflicts } from '../core/store.js';
import { fixtureOutput } from '../core/dmx.js';
import { isMoving } from '../core/library.js';
import { builders, buildFixture } from './builders.js';
import { createBeam, glowTexture } from './beam.js';

const DEG = Math.PI / 180;
const QUALITY = {
  low: { lights: 12, shadows: 0, shadowSize: 512, pixelRatio: 1, bloomRes: 0.5 },
  medium: { lights: 24, shadows: 3, shadowSize: 1024, pixelRatio: 1.5, bloomRes: 0.5 },
  high: { lights: 40, shadows: 6, shadowSize: 1024, pixelRatio: 2, bloomRes: 0.6 },
};

export class Viewport {
  constructor(container) {
    this.container = container;
    this.views = new Map();      // id -> view
    this.solids = [];            // meshes waar bundels op stoppen
    this.pickables = [];
    this.clock = new THREE.Clock();
    this.mode = 'persp';
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this.raycaster = new THREE.Raycaster();
    this.aimMode = null;
    this.fps = 0;

    this._initRenderer();
    this._initScene();
    this._initControls();
    this._initPost();
    this._initEvents();
    this._applyQuality();

    on('doc', (p) => this.syncAll(p));
    on('object', ({ id, patch }) => this.onObjectPatch(id, patch));
    on('selection', () => this.onSelection());
    on('settings', (s) => this.onSettings(s));

    const loop = () => { this._raf = requestAnimationFrame(loop); this.render(); };
    loop();
  }

  // ---------- init ----------
  _initRenderer() {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(r.domElement);
    r.domElement.classList.add('gl');
    this.renderer = r;

    const lr = new CSS2DRenderer();
    lr.domElement.className = 'labels';
    this.container.appendChild(lr.domElement);
    this.labelRenderer = lr;
  }

  _initScene() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050608');
    this.scene = scene;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = this.envTex;
    scene.environmentIntensity = 0.06;

    this.hemi = new THREE.HemisphereLight(0x9fb4ff, 0x1a1410, 0.25);
    scene.add(this.hemi);

    this.grid = new THREE.GridHelper(60, 60, 0x2a3140, 0x171b22);
    this.grid.position.y = 0.002;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.55;
    scene.add(this.grid);

    // Lichtenpool: vaste set SpotLights die aan de helderste fixtures wordt toegewezen
    this.lightPool = [];
    this.lightRoot = new THREE.Group();
    scene.add(this.lightRoot);

    this.world = new THREE.Group();
    scene.add(this.world);

    // Camera's
    const aspect = 1;
    this.persp = new THREE.PerspectiveCamera(45, aspect, 0.05, 500);
    this.persp.position.set(10, 7.5, 16);
    this.ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 500);
    this.camera = this.persp;

    // multiselect pivot
    this.pivot = new THREE.Object3D();
    scene.add(this.pivot);

    // focus-marker
    const fm = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.16, 32), new THREE.MeshBasicMaterial({ color: 0xffb020, side: THREE.DoubleSide, depthTest: false, transparent: true }));
    fm.rotation.x = -Math.PI / 2; fm.renderOrder = 20; fm.visible = false;
    this.focusMarker = fm;
    scene.add(fm);
  }

  _buildLightPool() {
    const q = QUALITY[state.doc?.settings?.quality || 'high'];
    const shadowsOn = state.doc?.settings?.shadows !== false;
    this.lightPool.forEach((l) => { this.lightRoot.remove(l); this.lightRoot.remove(l.target); l.dispose?.(); });
    this.lightPool = [];
    for (let i = 0; i < q.lights; i++) {
      const l = new THREE.SpotLight(0xffffff, 0, 0, 0.3, 0.3, 2);
      l.castShadow = shadowsOn && i < q.shadows;
      if (l.castShadow) {
        l.shadow.mapSize.set(q.shadowSize, q.shadowSize);
        l.shadow.bias = -0.0004;
        l.shadow.normalBias = 0.02;
        l.shadow.camera.near = 0.2;
        l.shadow.camera.far = 60;
      }
      l.visible = true;
      this.lightRoot.add(l);
      this.lightRoot.add(l.target);
      this.lightPool.push(l);
    }
  }

  _initControls() {
    const c = new OrbitControls(this.persp, this.renderer.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.target.set(0, 2, -3);
    c.screenSpacePanning = true;
    c.maxPolarAngle = Math.PI * 0.495;
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.orbit = c;

    const t = new TransformControls(this.camera, this.renderer.domElement);
    t.setSize(0.9);
    t.addEventListener('dragging-changed', (e) => {
      this.orbit.enabled = !e.value;
      if (e.value) this._beginTransform();
      else this._endTransform();
    });
    t.addEventListener('objectChange', () => this._onTransformChange());
    this.transform = t;
    this.scene.add(t.getHelper());
  }

  _initPost() {
    const size = new THREE.Vector2(1, 1);
    const composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(this.renderPass);
    this.outline = new OutlinePass(size, this.scene, this.camera);
    this.outline.edgeStrength = 4;
    this.outline.edgeGlow = 0.2;
    this.outline.edgeThickness = 1.2;
    this.outline.visibleEdgeColor.set('#ffb020');
    this.outline.hiddenEdgeColor.set('#6b4a10');
    composer.addPass(this.outline);
    this.bloom = new UnrealBloomPass(size, 0.8, 0.55, 0.82);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  _initEvents() {
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.container);
    this.resize();

    const el = this.renderer.domElement;
    let down = null;
    // Rechthoek-selectie: ⌘/Ctrl + slepen
    let box = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && (e.metaKey || e.ctrlKey) && !this.transform.axis) {
        this.orbit.enabled = false;
        const r = this.container.getBoundingClientRect();
        box = { x0: e.clientX, y0: e.clientY, el: document.createElement('div'), r, add: e.shiftKey };
        box.el.className = 'sel-rect';
        this.container.append(box.el);
        el.setPointerCapture(e.pointerId);
        return;
      }
    }, true);
    el.addEventListener('pointermove', (e) => {
      if (!box) return;
      const x = Math.min(box.x0, e.clientX) - box.r.left, y = Math.min(box.y0, e.clientY) - box.r.top;
      Object.assign(box.el.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - box.x0) + 'px', height: Math.abs(e.clientY - box.y0) + 'px' });
    });
    el.addEventListener('pointerup', (e) => {
      if (!box) return;
      const x1 = Math.min(box.x0, e.clientX), x2 = Math.max(box.x0, e.clientX), y1 = Math.min(box.y0, e.clientY), y2 = Math.max(box.y0, e.clientY);
      box.el.remove();
      this.orbit.enabled = true;
      const hits = [];
      if (x2 - x1 > 4 || y2 - y1 > 4) {
        const v3 = new THREE.Vector3();
        for (const [id, v] of this.views) {
          const o = v.obj;
          if (o.locked || o.hidden || o.type === 'floor') continue;
          v.root.getWorldPosition(v3).project(this.camera);
          if (v3.z > 1) continue;
          const sx = box.r.left + (v3.x + 1) / 2 * box.r.width, sy = box.r.top + (1 - v3.y) / 2 * box.r.height;
          if (sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2) hits.push(id);
        }
        // fixtures hebben voorrang: als er fixtures in zitten, alleen die
        const fx = hits.filter((id) => getObj(id)?.type === 'fixture');
        select(fx.length ? fx : hits, { add: box.add });
      }
      box = null;
      down = null;
    });
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button }; });
    el.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 5 && down.b === 0 && !this.transform.dragging) this._click(e);
      down = null;
    });
    el.addEventListener('dblclick', (e) => {
      const hit = this._pick(e);
      if (hit) this.frameObjects([hit]);
    });
    el.addEventListener('pointermove', (e) => {
      if (this.aimMode) {
        const p = this._surfacePoint(e);
        this.focusMarker.visible = !!p;
        if (p) this.focusMarker.position.copy(p).add(new THREE.Vector3(0, 0.01, 0));
      }
    });
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.labelRenderer.setSize(w, h);
    this.composer.setSize(w, h);
    const q = QUALITY[state.doc?.settings?.quality || 'high'];
    this.bloom.resolution.set(w * q.bloomRes, h * q.bloomRes);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this._updateOrtho();
  }

  _updateOrtho() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    const half = this.orthoSize || 10;
    this.ortho.left = -half * (w / h); this.ortho.right = half * (w / h);
    this.ortho.top = half; this.ortho.bottom = -half;
    this.ortho.updateProjectionMatrix();
  }

  _applyQuality() {
    const q = QUALITY[state.doc?.settings?.quality || 'high'];
    this.renderer.setPixelRatio(Math.min(q.pixelRatio, window.devicePixelRatio || 1));
    this.composer.setPixelRatio?.(Math.min(q.pixelRatio, window.devicePixelRatio || 1));
    this._buildLightPool();
    this.resize();
  }

  // ---------- camera ----------
  setView(mode) {
    this.mode = mode;
    const target = this.orbit.target.clone();
    if (mode === 'persp') {
      this.camera = this.persp;
      this.orbit.object = this.persp;
      this.orbit.enableRotate = true;
      this.orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    } else {
      this.camera = this.ortho;
      this.orbit.object = this.ortho;
      this.orbit.enableRotate = false;
      this.orbit.mouseButtons.LEFT = THREE.MOUSE.PAN;
      const d = 80;
      if (mode === 'top') { this.ortho.position.set(target.x, d, target.z + 0.0001); this.ortho.up.set(0, 0, -1); }
      if (mode === 'front') { this.ortho.position.set(target.x, target.y, target.z + d); this.ortho.up.set(0, 1, 0); }
      if (mode === 'side') { this.ortho.position.set(target.x + d, target.y, target.z); this.ortho.up.set(0, 1, 0); }
      this.ortho.lookAt(target);
      this.orthoSize = this.orthoSize || 10;
      this.ortho.zoom = 1;
      this._updateOrtho();
    }
    this.renderPass.camera = this.camera;
    this.outline.renderCamera = this.camera;
    this.transform.camera = this.camera;
    this.orbit.update();
    emit('view', mode);
  }

  frameObjects(ids) {
    const box = new THREE.Box3();
    let any = false;
    const list = ids && ids.length ? ids : [...this.views.keys()].filter((id) => this.views.get(id)?.obj.type !== 'floor');
    for (const id of list) {
      const v = this.views.get(id);
      if (!v) continue;
      const b = new THREE.Box3().setFromObject(v.root);
      if (!b.isEmpty()) { box.union(b); any = true; }
    }
    if (!any) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = Math.max(3, size * 0.95);
    this.orbit.target.copy(c);
    if (this.camera === this.persp) {
      const dir = ids && ids.length ? this.persp.position.clone().sub(c).normalize() : new THREE.Vector3(0.38, 0.32, 1).normalize();
      this.persp.position.copy(c).addScaledVector(dir, dist);
    } else {
      this.orthoSize = Math.max(2, size * 0.6);
      this.ortho.zoom = 1;
      this.setView(this.mode);
    }
    this.orbit.update();
  }

  // ---------- synchronisatie ----------
  syncAll(payload) {
    const full = !payload || ['load', 'undo', 'types'].includes(payload.reason);
    const objs = state.doc.objects;
    const alive = new Set(objs.map((o) => o.id));
    for (const [id, v] of this.views) if (!alive.has(id)) this._disposeView(id, v);
    // ouders eerst
    const ordered = [];
    const seen = new Set();
    const visit = (o) => {
      if (seen.has(o.id)) return;
      if (o.parent) { const p = getObj(o.parent); if (p) visit(p); }
      seen.add(o.id); ordered.push(o);
    };
    objs.forEach(visit);
    for (const o of ordered) {
      const v = this.views.get(o.id);
      if (full || !v || v.obj !== o || v.parentId !== (o.parent || null)) this._rebuildView(o);
    }
    this._refreshLists();
    this.onSelection();
    this._updateLabels();
  }

  onObjectPatch(id, patch) {
    const o = getObj(id);
    if (!o) return;
    const GEO = ['typeId', 'hang', 'length', 'size', 'style', 'color', 'width', 'depth', 'height', 'thickness', 'diameter', 'brightness'];
    const needsRebuild = Object.keys(patch).some((k) => GEO.includes(k));
    const v = this.views.get(id);
    if (!needsRebuild && v) {
      v.obj = o;
      this._applyTransform(v.root, o); v.dirtyBeam = true; this._markChildren(id);
      if ('locked' in patch) this.onSelection();
    }
    else {
      this._rebuildView(o);
      // kinderen opnieuw ophangen
      for (const c of state.doc.objects.filter((x) => x.parent === id)) this._rebuildView(c);
      this._refreshLists();
      this.onSelection();
    }
    this._updateLabels();
  }

  _markChildren(id) {
    for (const c of state.doc.objects) if (c.parent === id) { const v = this.views.get(c.id); if (v) v.dirtyBeam = true; this._markChildren(c.id); }
  }

  _applyTransform(obj3d, o) {
    obj3d.position.set(...o.position);
    obj3d.rotation.set(o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG, 'YXZ');
    obj3d.visible = o.hidden !== true;
  }

  _disposeView(id, v) {
    if (v.label) { v.label.element.remove(); }
    // kinderen niet weggooien, enkel ontkoppelen (worden apart opnieuw gehangen)
    for (const ch of [...v.root.children]) if (ch.userData.objId && ch.userData.objId !== id) this.world.attach(ch);
    v.root.parent && v.root.parent.remove(v.root);
    v.root.traverse((m) => { if (m.isMesh && m.geometry && !m.userData.isBeam && m.geometry !== v.sharedGeo) m.geometry.dispose?.(); });
    if (v.beam) v.beam.material.dispose();
    if (v.glow) v.glow.material.dispose();
    if (v.lensMat) v.lensMat.dispose();
    this.views.delete(id);
  }

  _rebuildView(o) {
    const old = this.views.get(o.id);
    const kids = old ? old.root.children.filter((c) => c.userData.objId && c.userData.objId !== o.id) : [];
    if (old) this._disposeView(o.id, old);

    let view;
    if (o.type === 'fixture') view = this._buildFixtureView(o);
    else {
      const b = builders[o.type];
      if (!b) return;
      const root = b(o);
      view = { root, obj: o };
    }
    view.root.userData.objId = o.id;
    view.root.traverse((m) => { if (!m.userData.objId) m.userData.objId = o.id; });
    view.root.userData.objId = o.id;
    this._applyTransform(view.root, o);

    const parent = o.parent && this.views.get(o.parent);
    (parent ? parent.root : this.world).add(view.root);
    kids.forEach((k) => { view.root.add(k); const ko = getObj(k.userData.objId); if (ko) this._applyTransform(k, ko); });
    view.dirtyBeam = true;
    view.parentId = o.parent || null;
    this.views.set(o.id, view);
  }

  _buildFixtureView(o) {
    const type = getType(o.typeId);
    const f = buildFixture(o, type);
    const beam = createBeam();
    beam.userData.objId = o.id;
    f.emitter.add(beam);
    beam.raycast = () => {};

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    glow.scale.setScalar(f.lensR * 6);
    glow.raycast = () => {};
    glow.renderOrder = 11;
    f.emitter.add(glow);

    // label
    const div = document.createElement('div');
    div.className = 'fx-label';
    const label = new CSS2DObject(div);
    label.position.set(0, 0, 0);
    f.root.add(label);

    return {
      ...f, obj: o, type, beam, glow, label, labelEl: div,
      moving: isMoving(type), dirtyBeam: true,
      lastDir: new THREE.Vector3(), beamLen: 10, out: { intensity: 0, color: new THREE.Color(), beam: 20 },
    };
  }

  _refreshLists() {
    this.solids = [];
    this.pickables = [];
    for (const v of this.views.values()) {
      v.root.traverse((m) => {
        if (!m.isMesh) return;
        if (m.userData.solid && m.visible !== false) this.solids.push(m);
        if (!m.userData.isBeam) this.pickables.push(m);
      });
    }
  }

  _updateLabels() {
    const show = state.doc.settings.labels;
    const conflicts = patchConflicts();
    for (const v of this.views.values()) {
      if (!v.label) continue;
      const o = v.obj;
      v.label.visible = show && o.hidden !== true;
      const addr = o.universe && o.address ? `${o.universe}.${String(o.address).padStart(3, '0')}` : 'niet gepatcht';
      const isSel = state.selection.includes(o.id);
      const showAddr = isSel || conflicts.has(o.id) || !(o.universe && o.address);
      v.labelEl.innerHTML = `<b>${o.fid ?? ''}</b>${showAddr ? `<span>${addr}</span>` : ''}`;
      v.labelEl.classList.toggle('conflict', conflicts.has(o.id));
      v.labelEl.classList.toggle('unpatched', !(o.universe && o.address));
      v.labelEl.classList.toggle('sel', state.selection.includes(o.id));
      // label onder de fixture (hangend) of erboven (staand)
      v.label.position.set(0, o.hang !== false ? -0.75 : 0.85, 0);
    }
  }

  onSettings(s) {
    if (this._lastQuality !== s.quality || this._lastShadows !== s.shadows) {
      this._lastQuality = s.quality; this._lastShadows = s.shadows;
      this._applyQuality();
    }
    this.grid.visible = s.floorGrid !== false;
    this.hemi.intensity = 0.05 + s.ambient * 3.5;
    this.scene.environmentIntensity = 0.02 + s.ambient * 1.2;
    this.bloom.strength = s.bloom ?? 0.8;
    this.transform.setTranslationSnap(s.snap ? s.snapMove : null);
    this.transform.setRotationSnap(s.snap ? s.snapRotate * DEG : null);
    this._updateLabels();
  }

  // ---------- selectie & picking ----------
  _ndc(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  _pick(e) {
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      const id = h.object.userData.objId;
      const o = id && getObj(id);
      if (!o || o.locked) continue;
      return id;
    }
    return null;
  }

  // Punt op een oppervlak (vloer/toneel/objecten) of het grondvlak
  _surfacePoint(e, { includeRig = false } = {}) {
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const list = includeRig ? this.pickables : this.solids;
    const hits = this.raycaster.intersectObjects(list, false);
    if (hits.length) return hits[0].point.clone();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, p) ? p : null;
  }

  // Voor slepen vanuit de bibliotheek: geeft { point, rigId, hangLocal }
  placementAt(clientX, clientY) {
    const e = { clientX, clientY };
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      const id = h.object.userData.objId;
      const o = id && getObj(id);
      if (!o) continue;
      if (o.type === 'truss' || o.type === 'pipe') {
        const v = this.views.get(id);
        const local = v.root.worldToLocal(h.point.clone());
        const half = (o.length || 3) / 2;
        local.x = Math.max(-half + 0.1, Math.min(half - 0.1, local.x));
        local.y = v.root.userData.hangY ?? -0.15;
        local.z = 0;
        return { point: h.point.clone(), rigId: id, local };
      }
      if (h.object.userData.solid) return { point: h.point.clone(), rigId: null };
    }
    const p = this._surfacePoint(e);
    return p ? { point: p, rigId: null } : null;
  }

  _click(e) {
    if (this.aimMode) {
      const p = this._surfacePoint(e);
      if (p) this.aimMode(p);
      this.endAim();
      return;
    }
    const id = this._pick(e);
    const multi = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!id) { if (!multi) select([]); return; }
    // klik op fixture die aan truss hangt: selecteer fixture; Alt-klik: selecteer ouder
    let target = id;
    if (e.altKey) { const o = getObj(id); if (o?.parent) target = o.parent; }
    select(target, { toggle: multi });
  }

  startAim(cb) {
    this.aimMode = cb;
    this.renderer.domElement.classList.add('aiming');
    emit('aim', true);
  }
  endAim() {
    this.aimMode = null;
    this.focusMarker.visible = false;
    this.renderer.domElement.classList.remove('aiming');
    emit('aim', false);
  }

  onSelection() {
    const sel = state.selection.filter((id) => this.views.has(id) && !getObj(id)?.locked);
    this.outline.selectedObjects = sel.map((id) => {
      const v = this.views.get(id);
      return v.obj.type === 'fixture' ? v.mount : v.root;
    });
    this.transform.detach();
    if (sel.length === 1) {
      this.transform.attach(this.views.get(sel[0]).root);
    } else if (sel.length > 1) {
      const c = new THREE.Vector3();
      sel.forEach((id) => c.add(this.views.get(id).root.getWorldPosition(new THREE.Vector3())));
      c.divideScalar(sel.length);
      this.pivot.position.copy(c);
      this.pivot.quaternion.identity();
      this.pivot.updateMatrixWorld();
      this.transform.attach(this.pivot);
    }
    this.setTool(state.tool);
    this._updateLabels();
    // focuspunt tonen bij 1 conventionele fixture
    const one = sel.length === 1 && getObj(sel[0]);
    if (one && one.type === 'fixture' && one.focus && !this.aimMode) {
      this.focusMarker.position.set(...one.focus);
      this.focusMarker.visible = true;
    } else if (!this.aimMode) this.focusMarker.visible = false;
  }

  setTool(tool) {
    state.tool = tool;
    if (tool === 'select') { this.transform.enabled = false; this.transform.getHelper().visible = false; return; }
    this.transform.enabled = true;
    this.transform.getHelper().visible = !!this.transform.object;
    this.transform.setMode(tool === 'rotate' ? 'rotate' : 'translate');
    this.transform.setSpace(tool === 'rotate' ? 'local' : 'world');
  }

  _beginTransform() {
    const sel = state.selection.filter((id) => this.views.has(id));
    // objecten waarvan een ouder ook geselecteerd is, niet apart bewegen
    this._moving = sel.filter((id) => { let p = getObj(id)?.parent; while (p) { if (sel.includes(p)) return false; p = getObj(p)?.parent; } return true; })
      .map((id) => {
        const r = this.views.get(id).root;
        return { id, root: r, pos: r.getWorldPosition(new THREE.Vector3()), quat: r.getWorldQuaternion(new THREE.Quaternion()) };
      });
    this._pivotStart = { pos: this.pivot.position.clone(), quat: this.pivot.quaternion.clone() };
  }

  _onTransformChange() {
    if (this.transform.object === this.pivot && this._moving) {
      const dq = this.pivot.quaternion.clone().multiply(this._pivotStart.quat.clone().invert());
      for (const m of this._moving) {
        const wp = m.pos.clone().sub(this._pivotStart.pos).applyQuaternion(dq).add(this.pivot.position);
        const wq = dq.clone().multiply(m.quat);
        const parent = m.root.parent;
        parent.updateMatrixWorld();
        m.root.position.copy(parent.worldToLocal(wp));
        const pq = parent.getWorldQuaternion(new THREE.Quaternion());
        m.root.quaternion.copy(pq.invert().multiply(wq));
      }
    }
    for (const v of this.views.values()) v.dirtyBeam = true;
  }

  _endTransform() {
    const list = this._moving || [];
    for (const m of list) {
      const o = getObj(m.id);
      const r = m.root;
      const e = new THREE.Euler().setFromQuaternion(r.quaternion, 'YXZ');
      o.position = [r.position.x, r.position.y, r.position.z].map((x) => +x.toFixed(4));
      o.rotation = [e.x / DEG, e.y / DEG, e.z / DEG].map((x) => +x.toFixed(3));
      emit('object', { id: m.id, patch: { position: o.position, rotation: o.rotation } });
    }
    this._moving = null;
    commit(state.tool === 'rotate' ? 'Gedraaid' : 'Verplaatst', { structural: false });
  }

  // Wereldpositie van een object (voor eigenschappenpaneel)
  worldPosition(id) {
    const v = this.views.get(id);
    return v ? v.root.getWorldPosition(new THREE.Vector3()) : null;
  }

  // Pan/tilt (graden) die een fixture nodig heeft om naar een wereldpunt te wijzen
  aimAngles(id, point) {
    const v = this.views.get(id);
    if (!v) return null;
    v.root.updateMatrixWorld(true);
    const yokeWorld = v.yoke.getWorldPosition(new THREE.Vector3());
    const dirW = new THREE.Vector3(...point).sub(yokeWorld).normalize();
    const mq = v.mount.getWorldQuaternion(new THREE.Quaternion()).invert();
    const d = dirW.applyQuaternion(mq);
    const tilt = Math.acos(Math.max(-1, Math.min(1, d.y)));
    const pan = Math.atan2(d.x, d.z);
    return { pan: pan / DEG, tilt: tilt / DEG };
  }

  // ---------- render ----------
  _updateFixtures(t) {
    const haze = state.doc.settings.haze;
    const tmpDir = this._tmpV;
    const candidates = [];
    for (const v of this.views.values()) {
      if (v.obj.type !== 'fixture') continue;
      const o = v.obj;
      const out = fixtureOutput(o, t);
      // richting
      let pan = out.pan, tilt = out.tilt;
      if (!v.moving) {
        if (o.focus) {
          const a = this.aimAngles(o.id, o.focus);
          if (a) { pan = a.pan; tilt = a.tilt; }
        } else { pan = o.aimPan ?? 0; tilt = o.aimTilt ?? 0; }
      }
      v.yoke.rotation.y = pan * DEG;
      v.head.rotation.x = tilt * DEG;

      const I = o.hidden ? 0 : out.intensity;
      v.out.intensity = I;
      v.out.color.setRGB(out.color[0], out.color[1], out.color[2]);
      v.out.beam = out.beam;

      // lens
      v.lensMat.color.copy(v.out.color).multiplyScalar(0.04 + I * 6);
      v.glow.material.color.copy(v.out.color).multiplyScalar(I * 1.1);
      v.glow.visible = I > 0.01;

      // bundel
      v.emitter.updateWorldMatrix(true, false);
      const pos = v.emitter.getWorldPosition(this._tmpV2);
      tmpDir.set(0, 1, 0).transformDirection(v.emitter.matrixWorld);
      if (v.dirtyBeam || tmpDir.distanceToSquared(v.lastDir) > 1e-6 || !v.lastPos || pos.distanceToSquared(v.lastPos) > 1e-6) {
        this.raycaster.set(pos, tmpDir);
        this.raycaster.near = 0.05; this.raycaster.far = 60;
        const hit = this.raycaster.intersectObjects(this.solids, false)[0];
        v.beamLen = hit ? hit.distance : 40;
        v.lastDir.copy(tmpDir);
        v.lastPos = (v.lastPos || new THREE.Vector3()).copy(pos);
        v.dirtyBeam = false;
      }
      const u = v.beam.material.uniforms;
      const half = Math.min(80, out.beam) / 2 * DEG;
      u.uLen.value = v.beamLen;
      u.uTan.value = Math.tan(half);
      u.uLens.value = v.lensR * 0.9;
      u.uColor.value.copy(v.out.color);
      const narrowBoost = Math.min(3, Math.sqrt(20 / Math.max(2, out.beam)));
      u.uIntensity.value = I * narrowBoost * Math.min(2, (v.type.lumens || 5000) / 8000 + 0.4);
      u.uHaze.value = haze;
      u.uEdge.value = v.type.edge ?? 0.3;
      v.beam.visible = I > 0.003 && haze > 0.001;

      if (I > 0.003) candidates.push({ v, score: I * (v.type.lumens || 5000), pos: pos.clone(), dir: tmpDir.clone(), half });
    }

    // lichtpool toewijzen
    candidates.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.lightPool.length; i++) {
      const l = this.lightPool[i];
      const c = candidates[i];
      if (!c) { l.intensity = 0; l.visible = false; continue; }
      l.visible = true;
      l.position.copy(c.pos);
      l.target.position.copy(c.pos).addScaledVector(c.dir, 5);
      l.target.updateMatrixWorld();
      l.color.copy(c.v.out.color);
      l.angle = Math.min(1.45, c.half * 1.08);
      l.penumbra = Math.min(0.95, 0.12 + (c.v.type.edge ?? 0.3) * 0.8);
      const lumens = c.v.type.lumens || 5000;
      const solid = 2 * Math.PI * (1 - Math.cos(Math.max(0.02, c.half)));
      const cd = (lumens / solid) * 0.0024;
      l.intensity = Math.min(6000, cd) * c.v.out.intensity;
    }
  }

  render() {
    const dt = this.clock.getDelta();
    this._fpsAcc = (this._fpsAcc || 0) + dt; this._fpsN = (this._fpsN || 0) + 1;
    if (this._fpsAcc > 0.5) { this.fps = Math.round(this._fpsN / this._fpsAcc); this._fpsAcc = 0; this._fpsN = 0; emit('fps', this.fps); }
    if (!state.doc) return;
    this.orbit.update();
    this._updateFixtures(this.clock.elapsedTime);
    this.composer.render();
    this.labelRenderer.render(this.scene, this.camera);
  }

  screenshot() {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }
}
