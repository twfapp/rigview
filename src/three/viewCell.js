// RigView – extra aanzicht (vak) naast de hoofdweergave. Deelt de scène met de hoofdweergave,
// maar is bewust zuinig: geen schaduwen, geen nagloed, geen lichtval van de lichtpool (laag 1),
// en een lagere beeldsnelheid. Zo kun je 3D + plot + voor + zij tegelijk zien zonder je Mac te overbelasten.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { state, getObj, select, emit } from '../core/store.js';

const NAMES = { persp: '3D', top: 'Boven', front: 'Voor', side: 'Zij' };

export class ViewCell {
  constructor(viewport, el, mode, onModeChange) {
    this.vp = viewport;
    this.el = el;
    this.mode = mode;
    this.onModeChange = onModeChange;
    this.last = 0;

    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = false;
    r.domElement.classList.add('gl');
    el.append(r.domElement);
    this.renderer = r;

    this.persp = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
    this.ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 500);
    this.orthoSize = 9;
    this.controls = new OrbitControls(this.persp, r.domElement);
    this.controls.enableDamping = true;
    this.controls.screenSpacePanning = true;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

    // kopregel met aanzichtkeuze
    const head = document.createElement('div');
    head.className = 'cell-head';
    const sel = document.createElement('select');
    for (const [k, v] of Object.entries(NAMES)) { const o = document.createElement('option'); o.value = k; o.textContent = v; sel.append(o); }
    sel.value = mode;
    sel.addEventListener('change', () => { this.setMode(sel.value); onModeChange && onModeChange(sel.value); });
    head.append(sel);
    el.append(head);
    this.sel = sel;

    // klikken = selecteren, dubbelklik = inzoomen
    let down = null;
    r.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    r.domElement.addEventListener('pointerup', (e) => {
      if (!down || e.button !== 0) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
        const id = this.pick(e);
        if (id) select(id, { toggle: e.shiftKey || e.metaKey || e.ctrlKey }); else if (!e.shiftKey) select([]);
      }
      down = null;
    });
    r.domElement.addEventListener('dblclick', (e) => { const id = this.pick(e); this.frame(id ? [id] : null); });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.setMode(mode);
    this.frame(null);
  }

  get camera() { return this.mode === 'persp' ? this.persp : this.ortho; }

  setMode(mode) {
    this.mode = mode;
    this.sel.value = mode;
    const t = this.controls.target.clone();
    if (mode === 'persp') {
      this.controls.object = this.persp;
      this.controls.enableRotate = true;
      this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      if (this.persp.position.lengthSq() < 0.01) this.persp.position.set(t.x + 10, t.y + 7, t.z + 14);
    } else {
      this.controls.object = this.ortho;
      this.controls.enableRotate = false;
      this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
      const d = 80;
      if (mode === 'top') { this.ortho.position.set(t.x, d, t.z + 0.0001); this.ortho.up.set(0, 0, -1); }
      if (mode === 'front') { this.ortho.position.set(t.x, t.y, t.z + d); this.ortho.up.set(0, 1, 0); }
      if (mode === 'side') { this.ortho.position.set(t.x + d, t.y, t.z); this.ortho.up.set(0, 1, 0); }
      this.ortho.lookAt(t);
    }
    this.resize();
    this.controls.update();
  }

  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.persp.aspect = w / h; this.persp.updateProjectionMatrix();
    const s = this.orthoSize;
    this.ortho.left = -s * (w / h); this.ortho.right = s * (w / h); this.ortho.top = s; this.ortho.bottom = -s;
    this.ortho.updateProjectionMatrix();
  }

  _ndc(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  pick(e) {
    const rc = this.vp.raycaster;
    rc.setFromCamera(this._ndc(e), this.camera);
    for (const h of rc.intersectObjects(this.vp.pickables, false)) {
      const id = h.object.userData.objId;
      const o = id && getObj(id);
      if (o && !o.locked && o.type !== 'floor') return id;
    }
    return null;
  }

  frame(ids) {
    const box = new THREE.Box3();
    const list = ids && ids.length ? ids : [...this.vp.views.keys()].filter((id) => this.vp.views.get(id)?.obj.type !== 'floor');
    for (const id of list) { const v = this.vp.views.get(id); if (v) box.union(new THREE.Box3().setFromObject(v.root)); }
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    this.controls.target.copy(c);
    this.orthoSize = Math.max(2, size * 0.55);
    this.ortho.zoom = 1;
    if (this.mode === 'persp') this.persp.position.copy(c).add(new THREE.Vector3(0.5, 0.35, 1).normalize().multiplyScalar(Math.max(3, size)));
    this.setMode(this.mode);
  }

  render(now, idle) {
    const fps = idle ? 2 : 15;
    if (now - this.last < 1000 / fps) return;
    this.last = now;
    this.controls.update();
    const scene = this.vp.scene;
    // omgevingstextuur hoort bij de hoofdweergave (andere GPU-context) → hier even uit
    const env = scene.environment;
    const helper = this.vp.transform.getHelper();
    const hv = helper.visible;
    scene.environment = null;
    helper.visible = false;
    this.renderer.render(scene, this.camera);
    scene.environment = env;
    helper.visible = hv;
  }

  dispose() {
    this.ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.el.remove();
  }
}

export function viewName(m) { return NAMES[m] || m; }
