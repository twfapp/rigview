// De 3D-viewport: kern (renderer, scène, renderlus).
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
    on('object', ({ id, patch }) => this.onObjectPatch(id, patch));
    on('selection', () => this.onSelection());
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

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.labelRenderer.setSize(w, h);
    this.composer.setSize(w, h);
    const q = (QUALITY[state.doc?.settings?.quality] || QUALITY.medium);
    this.bloom.resolution.set(w * q.bloomRes, h * q.bloomRes);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this._updateOrtho();
  }

  _applyQuality() {
    const q = QUALITY[state.doc?.settings?.quality] || QUALITY.medium;
    this.renderer.setPixelRatio(Math.min(q.pixelRatio, window.devicePixelRatio || 1));
    this.composer.setPixelRatio?.(Math.min(q.pixelRatio, window.devicePixelRatio || 1));
    this._buildLightPool();
    this.resize();
  }


  onSettings(s) {
    if (this._lastQuality !== s.quality || this._lastShadows !== s.shadows) {
      this._lastQuality = s.quality; this._lastShadows = s.shadows;
      this._applyQuality();
      this._modeApplied = false;
    }
    this.applyViewMode();
    this.grid.visible = s.floorGrid !== false;
    this.hemi.intensity = 0.05 + s.ambient * 3.5;
    this.scene.environmentIntensity = 0.02 + s.ambient * 1.2;
    this.bloom.strength = s.bloom ?? 0.8;
    this.transform.setTranslationSnap(s.snap ? s.snapMove : null);
    this.transform.setRotationSnap(s.snap ? s.snapRotate * DEG : null);
    this._updateLabels();
  }


  render() {
    const dt = this.clock.getDelta();
    this._frameDt = Math.min(0.1, dt);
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

Object.assign(Viewport.prototype, cameraMethods, viewsMethods, selectionMethods, fixtureRenderMethods, buildModeMethods);
