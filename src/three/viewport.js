// De 3D-viewport: kern (renderer, scène, renderlus).
import { getPrefs } from '../core/prefs.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { state, on, emit } from '../core/store.js';
import { DEG, QUALITY } from './constants.js';
import { cameraMethods } from './camera.js';
import { viewsMethods } from './views.js';
import { selectionMethods } from './selection.js';
import { fixtureRenderMethods } from './fixtureRender.js';
import { buildModeMethods } from './buildMode.js';

// Opbouw (elk onderdeel in een eigen bestand):
//   viewport.js      – renderer, scène, controls, nabewerking, renderlus
//   camera.js        – aanzichten en inzoomen
//   views.js         – ontwerpobjecten omzetten naar 3D en labels
//   selection.js     – klikken, selecteren, richten, verplaatsen/draaien
//   fixtureRender.js – DMX → licht (bundels, lens, lichtpool)
//   buildMode.js     – Stage/Bouwen-weergave, maatlabels, richtlijnen, meetlat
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
    // Boven/voor/zij (orthografisch, near = -200): three.js zet de straal dan midden in het beeld, waardoor
    // trussen en lampen boven dat punt niet te klikken/slepen waren. Straal ver naar achteren laten beginnen.
    const setFromCamera = this.raycaster.setFromCamera.bind(this.raycaster);
    this.raycaster.setFromCamera = (coords, camera) => {
      setFromCamera(coords, camera);
      this.raycaster.near = 0; this.raycaster.far = Infinity; // de bundels zetten near/far voor hun eigen stralen
      if (camera.isOrthographicCamera) this.raycaster.ray.origin.addScaledVector(this.raycaster.ray.direction, -1000);
    };
    this.aimMode = null;
    this.fps = 0;

    this._initRenderer();
    this._initScene();
    this._initControls();
    this._initPost();
    this._initEvents();
    this._initBuildMode();
    this._applyQuality();

    on('doc', (p) => this.syncAll(p));
    // fabrieksmodel klaar met laden → fixtures opnieuw opbouwen
    let modelT;
    on('gdtf-model-ready', () => { clearTimeout(modelT); modelT = setTimeout(() => this.syncAll({ reason: 'types' }), 150); });
    on('object', ({ id, patch }) => { this._labelsDirty = true; this.onObjectPatch(id, patch); });
    on('selection', () => { this._labelsDirty = true; this.onSelection(); });
    on('doc', () => { this._labelsDirty = true; });
    on('changed', () => { this._labelsDirty = true; });
    on('settings', (s) => this.onSettings(s));

    // Renderlus met fps-limiet; op de achtergrond (venster niet actief/verborgen) bijna stil
    this._last = 0;
    this.extraCells = [];
    const loop = (now) => {
      this._raf = requestAnimationFrame(loop);
      const q = QUALITY[state.doc?.settings?.quality] || QUALITY.medium;
      const idle = document.hidden || !document.hasFocus();
      for (const c of this.extraCells) c.render(now, idle);
      const fps = idle ? 4 : q.fps;
      if (now - this._last < 1000 / fps - 2) return;
      this._last = now;
      this.render();
    };
    loop(performance.now());
  }


  // ---------- init ----------
  _initRenderer() {
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'default', preserveDrawingBuffer: false });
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
    this.persp.layers.enable(1); this.ortho.layers.enable(1);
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

  _initControls() {
    const c = new OrbitControls(this.persp, this.renderer.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.target.set(0, 2, -3);
    c.screenSpacePanning = true;
    c.maxPolarAngle = Math.PI * 0.495;
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.orbit = c;
    // tijdens draaien/zoomen tijdelijk een lagere resolutie: voelt veel vloeiender
    c.addEventListener('start', () => { this._interacting = true; });
    c.addEventListener('end', () => { this._interacting = false; });

    const t = new TransformControls(this.camera, this.renderer.domElement);
    t.setSize(1.1);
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
    // randen gladmaken (truss, lampen): de renderer zelf heeft geen antialias i.v.m. de nabewerking
    this.fxaa = new ShaderPass(FXAAShader);
    composer.addPass(this.fxaa);
    this.composer = composer;
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.labelRenderer.setSize(w, h);
    this.composer.setSize(w, h);
    if (this.fxaa) { const pr = this.renderer.getPixelRatio(); this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr)); }
    const q = (QUALITY[state.doc?.settings?.quality] || QUALITY.medium);
    this.bloom.resolution.set(w * q.bloomRes, h * q.bloomRes);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this._updateOrtho();
  }

  _applyQuality() {
    this._dynScale = 1;
    this._applyRes();
    this._buildLightPool();
    this.resize();
  }

  // Resolutie = kwaliteit × automatische schaal (zakt bij lage fps) × interactie (lager tijdens draaien)
  _applyRes() {
    const q = QUALITY[state.doc?.settings?.quality] || QUALITY.medium;
    const dpr = window.devicePixelRatio || 1;
    const base = Math.min(dpr >= 1.75 ? Math.max(q.pixelRatio, q.retina || 1) : q.pixelRatio, dpr);
    const pr = Math.max(0.5, base * (this._dynScale || 1));
    if (Math.abs(pr - (this._pr || 0)) < 0.01) return;
    this._pr = pr;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio?.(pr);
    this.resize();
  }

  // Automatisch bijsturen: te traag → resolutie omlaag, ruim snel genoeg → weer omhoog
  _adapt(fps) {
    if (getPrefs?.().perf?.adaptive === false) return;
    const q = QUALITY[state.doc?.settings?.quality] || QUALITY.medium;
    if (document.hidden || this._interacting) return;
    this._slow = fps < q.fps * 0.7 ? (this._slow || 0) + 1 : 0;
    this._fast = fps >= q.fps * 0.92 ? (this._fast || 0) + 1 : 0;
    const s = this._dynScale || 1;
    // rustig bijsturen (pas na een paar seconden), kleine stappen, niet lager dan 60 %: geen flikkeren
    // ging het mis vlak na een stap omhoog, dan veel langer wachten met de volgende (geen heen-en-weer springen)
    this._upWait = this._upWait || 30;
    const now = performance.now();
    if (this._slow >= 5 && s > 0.6) {
      if (now - (this._lastUp || 0) < 25000) this._upWait = Math.min(this._upWait * 2, 1200);
      this._dynScale = Math.max(0.6, +(s - 0.125).toFixed(3)); this._slow = 0; this._fast = 0; this._applyRes();
    } else if (this._fast >= this._upWait && s < 1) { this._dynScale = Math.min(1, +(s + 0.125).toFixed(3)); this._fast = 0; this._lastUp = now; this._applyRes(); }
  }


  onSettings(s) {
    if (this._lastQuality !== s.quality || this._lastShadows !== s.shadows) {
      this._lastQuality = s.quality; this._lastShadows = s.shadows;
      this._applyQuality();
      this._modeApplied = false;
    }
    this.applyViewMode();
    this.grid.visible = s.floorGrid !== false;
    this._applyBuildLight(); // werklicht (Stage) of helderheid (Bouwen)
    this.bloom.strength = s.bloom ?? 0.8;
    this.transform.setTranslationSnap(s.snap ? s.snapMove : null);
    this.transform.setRotationSnap(s.snap ? s.snapRotate * DEG : null);
    this._updateLabels();
  }


  render() {
    const dt = this.clock.getDelta();
    this._frameDt = Math.min(0.1, dt);
    this._fpsAcc = (this._fpsAcc || 0) + dt; this._fpsN = (this._fpsN || 0) + 1;
    if (this._fpsAcc > 0.5) { this.fps = Math.round(this._fpsN / this._fpsAcc); this._fpsAcc = 0; this._fpsN = 0; emit('fps', this.fps); this._adapt(this.fps); }
    if (!state.doc) return;
    this.orbit.update();
    this._updateFixtures(this.clock.elapsedTime);
    this.composer.render();
    // labels (HTML) alleen bijwerken als de camera of het ontwerp veranderd is: scheelt veel werk
    const m = this.camera.matrixWorld.elements, pm = this.camera.projectionMatrix.elements;
    const key = m[0] + m[5] * 3 + m[10] * 7 + m[12] * 11 + m[13] * 13 + m[14] * 17 + pm[0] * 19 + pm[5] * 23;
    if (key !== this._labelKey || this._labelsDirty || (this._labelTick = (this._labelTick || 0) + 1) % 30 === 0) {
      this._labelKey = key; this._labelsDirty = false;
      this.labelRenderer.render(this.scene, this.camera);
      this._declutterFloorDims?.();
    }
  }

  screenshot() {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }
}

Object.assign(Viewport.prototype, cameraMethods, viewsMethods, selectionMethods, fixtureRenderMethods, buildModeMethods);
