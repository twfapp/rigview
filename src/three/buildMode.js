// RigView – Weergavestanden (Stage / Bouwen), maatlabels, richtlijnen en de meetlat.
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { state, getObj, getType, emit } from '../core/store.js';
import { isMoving } from '../core/library.js';

const fmt = (v) => (Math.round(v * 100) / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Uiterlijk per stand
const LOOK = {
  stage: { bg: '#050608', grid1: 0x2a3140, grid2: 0x171b22, gridOpacity: 0.55 },
  build: { bg: '#1b1f27', grid1: 0x56627a, grid2: 0x313847, gridOpacity: 0.9 },
};

export const buildModeMethods = {
  _initBuildMode() {
    // extra licht voor de bouwstand: helder en neutraal
    this.buildSun = new THREE.DirectionalLight(0xffffff, 1.6);
    this.buildSun.position.set(8, 18, 12);
    this.buildFill = new THREE.HemisphereLight(0xdfe7ff, 0x3a3530, 1.4);
    this.buildSun.visible = this.buildFill.visible = true;
    this.buildSun.intensity = 0; this.buildFill.intensity = 0;
    this.scene.add(this.buildSun, this.buildFill);

    // meterlabels langs de assen
    this.axisLabels = new THREE.Group();
    for (let x = -14; x <= 14; x += 2) this.axisLabels.add(this._axisLabel(`${x} m`, x, 0.01, 1.2));
    for (let z = -12; z <= 8; z += 2) if (z !== 0) this.axisLabels.add(this._axisLabel(`${z} m`, -15.5, 0.01, z));
    this.scene.add(this.axisLabels);

    // meetlat
    this.measure = null;
    const lm = new THREE.LineBasicMaterial({ color: 0x5aa2ff, depthTest: false, transparent: true });
    this.measureLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), lm);
    this.measureLine.renderOrder = 30; this.measureLine.visible = false; this.measureLine.frustumCulled = false;
    const el = document.createElement('div'); el.className = 'measure-label';
    this.measureLabel = new CSS2DObject(el); this.measureLabel.visible = false;
    this.measureDots = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: 0x5aa2ff, depthTest: false }));
      m.renderOrder = 31; m.visible = false; this.scene.add(m); return m;
    });
    this.scene.add(this.measureLine, this.measureLabel);
  },

  _axisLabel(text, x, y, z) {
    const el = document.createElement('div');
    el.className = 'axis-label';
    el.textContent = text;
    const o = new CSS2DObject(el);
    o.position.set(x, y, z);
    return o;
  },

  applyViewMode() {
    const mode = state.doc.settings.viewMode === 'build' ? 'build' : 'stage';
    if (this._mode === mode && this._modeApplied) { this._updateDims(); return; }
    this._mode = mode; this._modeApplied = true;
    const L = LOOK[mode];
    this.scene.background = new THREE.Color(L.bg);
    const gc = this.grid.material;
    (Array.isArray(gc) ? gc : [gc]).forEach((m) => { m.opacity = L.gridOpacity; });
    this.scene.remove(this.grid);
    this.grid = new THREE.GridHelper(60, 60, L.grid1, L.grid2);
    this.grid.position.y = 0.002;
    this.grid.material.transparent = true;
    this.grid.material.opacity = L.gridOpacity;
    this.grid.visible = state.doc.settings.floorGrid !== false;
    this.scene.add(this.grid);
    const build = mode === 'build';
    this.buildSun.intensity = build ? 1.6 : 0;
    this.buildFill.intensity = build ? 1.4 : 0;
    this.axisLabels.visible = build;
    this.renderer.shadowMap.enabled = !build && state.doc.settings.shadows !== false;
    this.bloom.enabled = !build;
    this.renderer.toneMappingExposure = build ? 1.05 : 1.0;
    this.scene.traverse((m) => { if (m.material && !Array.isArray(m.material)) m.material.needsUpdate = true; });
    this._updateDims();
    emit('view-mode', mode);
  },

  // ---------- maatlabels ----------
  _addDimLabel(view) {
    const o = view.obj;
    if (o.type === 'fixture' || o.type === 'floor') return;
    const el = document.createElement('div');
    el.className = 'dim-label';
    const lab = new CSS2DObject(el);
    view.root.add(lab);
    view.dimLabel = lab; view.dimEl = el;
  },

  _dimText(o, wp) {
    switch (o.type) {
      case 'truss': return `${fmt(o.length)} m · hoogte ${fmt(wp.y)} m`;
      case 'pipe': return `${fmt(o.length)} m · hoogte ${fmt(wp.y)} m`;
      case 'stage': return `${fmt(o.width)} × ${fmt(o.depth)} m · ${fmt(o.height)} m hoog`;
      case 'box': return `${fmt(o.width)} × ${fmt(o.depth)} × ${fmt(o.height)} m`;
      case 'wall': return `${fmt(o.width)} × ${fmt(o.height)} m`;
      case 'screen': return `${fmt(o.width)} × ${fmt(o.height)} m`;
      case 'person': return `${fmt(o.height)} m`;
      default: return '';
    }
  },

  _updateDims() {
    const build = state.doc.settings.viewMode === 'build';
    const show = build && state.doc.settings.dimensions !== false;
    const v3 = new THREE.Vector3();
    for (const v of this.views.values()) {
      const o = v.obj;
      if (v.dimLabel) {
        v.dimLabel.visible = show && !o.hidden;
        if (show) {
          v.root.getWorldPosition(v3);
          const rig = o.type === 'truss' || o.type === 'pipe';
          v.dimEl.innerHTML = '';
          const inner = document.createElement('span');
          inner.textContent = (o.name ? `${o.name} · ` : '') + this._dimText(o, v3);
          v.dimEl.append(inner);
          v.dimEl.classList.toggle('right', rig);
          // truss/trekstang: label naast het rechteruiteinde; toneel/blokken: op de bovenkant
          const top = { stage: o.height, box: o.height, wall: o.height, screen: o.height, person: o.height }[o.type];
          if (rig) v.dimLabel.position.set((o.length || 3) / 2 + 0.25, 0, 0);
          else v.dimLabel.position.set(0, top != null ? top + 0.15 : 0.35, 0);
        }
      }
      if (v.labelEl) v.labelEl.classList.toggle('build', build);
    }
  },

  // richtlijn van conventionele fixture naar zijn richtpunt (alleen in bouwstand)
  _updateFocusLine(v, pos, dir) {
    const o = v.obj;
    const want = !v.moving && v.headIndex == null && !!o.focus && state.doc.settings.focusLines !== false && !o.hidden;
    if (!want) { if (v.focusLine) v.focusLine.visible = false; return; }
    if (!v.focusLine) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      v.focusLine = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xffb020, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.8 }));
      v.focusLine.frustumCulled = false;
      v.focusLine.raycast = () => {};
      this.scene.add(v.focusLine);
    }
    const a = v.focusLine.geometry.attributes.position;
    a.setXYZ(0, pos.x, pos.y, pos.z);
    a.setXYZ(1, o.focus[0], o.focus[1], o.focus[2]);
    a.needsUpdate = true;
    v.focusLine.computeLineDistances();
    v.focusLine.visible = true;
  },

  // ---------- meetlat ----------
  startMeasure() {
    this.measure = { points: [] };
    this.renderer.domElement.classList.add('aiming');
    this.measureDots.forEach((d) => (d.visible = false));
    this.measureLine.visible = false; this.measureLabel.visible = false;
    emit('measure', true);
  },
  endMeasure({ keep = true } = {}) {
    this.measure = null;
    this.renderer.domElement.classList.remove('aiming');
    if (!keep) { this.measureDots.forEach((d) => (d.visible = false)); this.measureLine.visible = false; this.measureLabel.visible = false; }
    emit('measure', false);
  },
  _measurePoint(e) {
    // klik op truss, toneel, vloer of object; met Shift alleen horizontaal/verticaal
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false).filter((h) => h.object.visible !== false);
    if (hits.length) return hits[0].point.clone();
    return this._surfacePoint(e);
  },
  _measureClick(e) {
    const p = this._measurePoint(e);
    if (!p) return;
    const pts = this.measure.points;
    if (pts.length >= 2) pts.length = 0;
    pts.push(p);
    this._drawMeasure(pts[0], pts[1] || p);
    if (pts.length === 2) this.endMeasure({ keep: true });
  },
  _measureMove(e) {
    if (!this.measure || this.measure.points.length !== 1) return;
    const p = this._measurePoint(e);
    if (p) this._drawMeasure(this.measure.points[0], p);
  },
  _drawMeasure(a, b) {
    const pos = this.measureLine.geometry.attributes.position;
    pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, b.x, b.y, b.z); pos.needsUpdate = true;
    this.measureDots[0].position.copy(a); this.measureDots[1].position.copy(b);
    this.measureDots[0].visible = true; this.measureDots[1].visible = a.distanceTo(b) > 0.001;
    this.measureLine.visible = true;
    const d = a.distanceTo(b);
    this.measureLabel.position.copy(a).add(b).multiplyScalar(0.5);
    this.measureLabel.element.innerHTML = `<b>${fmt(d)} m</b><span>↔ ${fmt(Math.hypot(b.x - a.x, b.z - a.z))} · ↕ ${fmt(Math.abs(b.y - a.y))}</span>`;
    this.measureLabel.visible = true;
  },
};
