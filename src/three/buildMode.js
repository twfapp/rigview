// RigView – Weergavestanden (Stage / Bouwen), maatlabels, richtlijnen, de meetlat en
// de positie-info tijdens verplaatsen.
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { propDef } from '../core/props.js';
import { state, getObj, getType, emit } from '../core/store.js';

const fmt = (v) => (Math.round(v * 100) / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sfmt = (v) => (v >= 0 ? '+' : '−') + fmt(Math.abs(v));

// Uiterlijk per stand. De Bouwen-stand heeft drie achtergronden (instelling buildBg).
const LOOK = {
  stage: { bg: '#050608', grid1: 0x2a3140, grid2: 0x171b22, gridOpacity: 0.55 },
  dark: { bg: '#1b1f27', grid1: 0x56627a, grid2: 0x313847, gridOpacity: 0.9 },
  grey: { bg: '#3a414e', grid1: 0x8e99ae, grid2: 0x58616f, gridOpacity: 0.9 },
  light: { bg: '#d3d7de', grid1: 0x6f7887, grid2: 0xa9b0bc, gridOpacity: 0.9 },
};
export const BUILD_BACKGROUNDS = [['dark', 'Donker'], ['grey', 'Grijs'], ['light', 'Licht']];

const SNAP_PX = 18; // binnen zoveel pixels klikt de meetlat vast op een lamp of truss-punt

export const buildModeMethods = {
  _initBuildMode() {
    // extra licht voor de bouwstand: helder en neutraal, van twee kanten (geen zwarte achterkanten)
    this.buildSun = new THREE.DirectionalLight(0xffffff, 0);
    this.buildSun.position.set(8, 18, 12);
    this.buildBack = new THREE.DirectionalLight(0xffffff, 0);
    this.buildBack.position.set(-10, 12, -14);
    this.buildFill = new THREE.HemisphereLight(0xdfe7ff, 0x3a3530, 0);
    this.scene.add(this.buildSun, this.buildBack, this.buildFill);

    // meterlabels langs de assen
    this.axisLabels = new THREE.Group();
    for (let x = -14; x <= 14; x += 2) this.axisLabels.add(this._axisLabel(`${x} m`, x, 0.01, 1.2));
    for (let z = -12; z <= 8; z += 2) if (z !== 0) this.axisLabels.add(this._axisLabel(`${z} m`, -15.5, 0.01, z));
    this.scene.add(this.axisLabels);

    // meetlat: lopende meting + bewaarde metingen
    this.measure = null;
    this.measurements = [];
    this._measLive = null;
    const sEl = document.createElement('div'); sEl.className = 'measure-snap';
    this._snapMark = new CSS2DObject(sEl); this._snapMark.visible = false;
    this.scene.add(this._snapMark);
    this._measureHint = document.createElement('div');
    this._measureHint.className = 'measure-hint';
    this._measureHint.hidden = true;
    this.container.append(this._measureHint);

    // positie-info tijdens verplaatsen/draaien
    const mi = document.createElement('div'); mi.className = 'move-info';
    this._moveInfo = new CSS2DObject(mi); this._moveInfo.visible = false;
    this._moveInfo.center.set(0, 1.15);
    const ml = new THREE.LineDashedMaterial({ color: 0xffb020, dashSize: 0.12, gapSize: 0.08, depthTest: false, transparent: true, opacity: 0.9 });
    this._moveTrail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), ml);
    this._moveTrail.renderOrder = 30; this._moveTrail.frustumCulled = false; this._moveTrail.visible = false; this._moveTrail.raycast = () => {};
    this._moveGhost = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, transparent: true, opacity: 0.7 }));
    this._moveGhost.renderOrder = 31; this._moveGhost.visible = false; this._moveGhost.raycast = () => {};
    this.scene.add(this._moveInfo, this._moveTrail, this._moveGhost);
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
    const s = state.doc.settings;
    const mode = s.viewMode === 'build' ? 'build' : 'stage';
    const lookKey = mode === 'build' ? (LOOK[s.buildBg] ? s.buildBg : 'grey') : 'stage';
    if (this._mode === mode && this._lookKey === lookKey && this._modeApplied) { this._applyBuildLight(); this._updateDims(); return; }
    const modeChanged = this._mode !== mode || !this._modeApplied;
    this._mode = mode; this._lookKey = lookKey; this._modeApplied = true;
    const L = LOOK[lookKey];
    this.scene.background = new THREE.Color(L.bg);
    this.scene.remove(this.grid);
    this.grid = new THREE.GridHelper(60, 60, L.grid1, L.grid2);
    this.grid.position.y = 0.002;
    this.grid.material.transparent = true;
    this.grid.material.opacity = L.gridOpacity;
    this.grid.visible = s.floorGrid !== false;
    this.scene.add(this.grid);
    const build = mode === 'build';
    this.container.classList.toggle('build-light', build && lookKey === 'light');
    this.axisLabels.visible = build;
    this._applyBuildLight();
    if (modeChanged) {
      this.renderer.shadowMap.enabled = !build && s.shadows !== false;
      this.bloom.enabled = !build;
      this.scene.traverse((m) => { if (m.material && !Array.isArray(m.material)) m.material.needsUpdate = true; });
      emit('view-mode', mode);
    }
    this._updateDims();
  },

  // Helderheid van de Bouwen-stand (instelling buildBrightness, 1 = standaard). In Stage uit.
  _applyBuildLight() {
    const s = state.doc.settings;
    const build = s.viewMode === 'build';
    const b = Math.max(0.2, Math.min(3, s.buildBrightness ?? 1));
    this.buildSun.intensity = build ? 2.2 * b : 0;
    this.buildBack.intensity = build ? 0.9 * b : 0;
    this.buildFill.intensity = build ? 1.9 * b : 0;
    // metalen delen (truss, lampbehuizingen) worden pas zichtbaar met omgevingslicht
    this.scene.environmentIntensity = build ? 0.55 * b : 0.02 + (s.ambient ?? 0.06) * 1.2;
    this.hemi.intensity = build ? 0.4 * b : 0.05 + (s.ambient ?? 0.06) * 3.5;
    this.renderer.toneMappingExposure = build ? 1.05 : 1.0;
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
      case 'prop': { const p = propDef(o); return `${fmt(p.w)} × ${fmt(p.d)} m`; }
      case 'person': return `${fmt(o.height)} m`;
      default: return '';
    }
  },

  _updateDims() {
    const build = state.doc.settings.viewMode === 'build';
    const show = build && state.doc.settings.dimensions !== false;
    this._updateFloorDims(show);
    const v3 = new THREE.Vector3();
    for (const v of this.views.values()) {
      const o = v.obj;
      if (v.dimLabel) {
        // instrumenten en podiumspullen: alleen een label als ze geselecteerd zijn (anders staat het beeld vol)
        v.dimLabel.visible = show && !o.hidden && (o.type !== 'prop' || state.selection.includes(o.id));
        if (show) {
          v.root.getWorldPosition(v3);
          const rig = o.type === 'truss' || o.type === 'pipe';
          v.dimEl.innerHTML = '';
          const inner = document.createElement('span');
          inner.textContent = (o.name ? `${o.name} · ` : '') + this._dimText(o, v3);
          v.dimEl.append(inner);
          v.dimEl.classList.toggle('right', rig);
          // truss/trekstang: label naast het rechteruiteinde; toneel/blokken: op de bovenkant
          const top = { stage: o.height, box: o.height, wall: o.height, screen: o.height, person: o.height, prop: propDef(o).top || propDef(o).h }[o.type];
          if (rig) v.dimLabel.position.set((o.length || 3) / 2 + 0.25, 0, 0);
          else v.dimLabel.position.set(0, top != null ? top + 0.15 : 0.35, 0);
        }
      }
      if (v.labelEl) v.labelEl.classList.toggle('build', build);
    }
  },

  // ---------- maten op de vloer (Bouwen) ----------
  // Toneel: breedte vóór de voorrand, hartlijn; de diepte staat als 'achterrand' in de maatketting. Per truss/buis een stippellijn eronder
  // op de vloer (of op het toneel). Dwarse trussen: één maatketting links met de afstand vanaf de voorrand.
  // Trussen in de diepte (zijbuizen): afstand tot de hartlijn. Labels schuiven uit elkaar (_declutterFloorDims).
  _updateFloorDims(show) {
    const objs = state.doc.objects.filter((o) => !o.hidden && (o.type === 'stage' || o.type === 'truss' || o.type === 'pipe'));
    const v3 = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    const info = objs.map((o) => {
      const v = this.views.get(o.id);
      if (!v) return null;
      v.root.updateWorldMatrix(true, false);
      v.root.matrixWorld.decompose(v3, q, sc);
      return { o, p: v3.clone(), q: q.clone() };
    }).filter(Boolean);
    const key = show ? JSON.stringify(info.map((i) => [i.o.id, i.o.name, i.o.length, i.o.width, i.o.depth, i.o.height, i.p.toArray().map((x) => x.toFixed(3)), i.q.toArray().map((x) => x.toFixed(3))])) : '';
    if (key === this._floorKey) return;
    this._floorKey = key;
    if (this.floorDims) {
      const labels = []; this.floorDims.traverse((x) => { if (x.isCSS2DObject) labels.push(x); });
      labels.forEach((x) => x.removeFromParent()); // haalt ook het HTML-label weg
      this.floorDims.traverse((x) => { x.geometry?.dispose?.(); x.material?.dispose?.(); });
      this.floorDims.removeFromParent();
    }
    this.floorDims = new THREE.Group();
    this.scene.add(this.floorDims);
    if (!show) return;
    const G = this.floorDims;
    const col = 0x6fb0ff;
    const line = (pts, dashed = false, color = col) => {
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.25, gapSize: 0.15, transparent: true, opacity: 0.9 })
        : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const l = new THREE.Line(g, m);
      if (dashed) l.computeLineDistances();
      l.raycast = () => {}; l.renderOrder = 5;
      G.add(l); return l;
    };
    const label = (text, pos, cls = '', prio = 1) => {
      const el = document.createElement('div');
      el.className = `floor-dim ${cls}`;
      const t = document.createElement('span'); t.textContent = text; el.append(t);
      const o = new CSS2DObject(el); o.position.copy(pos); o.userData.prio = prio; G.add(o); return o;
    };
    // maatlijn met haakse streepjes aan de uiteinden
    const dim = (a, b, text, tickDir, prio = 1) => {
      line([a, b]);
      const t = tickDir.clone().multiplyScalar(0.18);
      line([a.clone().sub(t), a.clone().add(t)]); line([b.clone().sub(t), b.clone().add(t)]);
      label(text, a.clone().add(b).multiplyScalar(0.5), 'dim', prio);
    };
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    const stage = info.find((i) => i.o.type === 'stage');
    const y0 = 0.015;
    // trussen/buizen: uiteinden op de vloer, en of ze dwars (links-rechts) of in de diepte lopen
    const rigs = info.filter((i) => i.o.type !== 'stage').map((r) => {
      const half = (r.o.length || 3) / 2;
      const a = new THREE.Vector3(-half, 0, 0).applyQuaternion(r.q).add(r.p);
      const b = new THREE.Vector3(half, 0, 0).applyQuaternion(r.q).add(r.p);
      const u = b.clone().sub(a).normalize();
      return { ...r, a, b, deep: Math.abs(u.z) > 0.7 };
    });
    let front = null, stageTop = 0, inStage = () => false, cx = 0, L = 0, R = 0;
    // buitenkant van alles (toneel + trussen) links en rechts: maatlijnen komen daarbuiten
    let minX = Infinity, maxX = -Infinity;
    rigs.forEach((r) => { minX = Math.min(minX, r.a.x, r.b.x); maxX = Math.max(maxX, r.a.x, r.b.x); });
    if (stage) {
      const s = stage.o, p = stage.p;
      const w = s.width || 12, d = s.depth || 8;
      stageTop = p.y + (s.height || 1);
      front = p.z + d / 2; cx = p.x;
      L = p.x - w / 2; R = p.x + w / 2;
      const B = p.z - d / 2;
      minX = Math.min(minX, L); maxX = Math.max(maxX, R);
      inStage = (x, z) => x >= L && x <= R && z >= B && z <= front;
      dim(new THREE.Vector3(L, y0, front + 0.7), new THREE.Vector3(R, y0, front + 0.7), `${s.name || 'Toneel'} breed ${fmt(w)} m`, Z, 3);
      // hartlijn over het toneel
      line([new THREE.Vector3(p.x, stageTop + 0.012, front + 0.3), new THREE.Vector3(p.x, stageTop + 0.012, B)], true, 0x9fd0ff);
      label('hartlijn', new THREE.Vector3(p.x, stageTop + 0.012, front + 0.15), 'axis', 2);
    }
    // projectie van elke truss op de vloer (of op het toneel)
    rigs.forEach((r) => {
      const yy = inStage(r.p.x, r.p.z) ? stageTop + 0.012 : y0;
      line([r.a.clone().setY(yy), r.b.clone().setY(yy)], true, 0xffc04d);
    });
    if (front == null) return;
    // Dwarse trussen: één ketting links naast alles, met per truss een streepje en de afstand vanaf de voorrand.
    const colX = minX - 0.8;
    const cross = rigs.filter((r) => !r.deep).sort((p, q2) => q2.p.z - p.p.z);
    const back = stage ? front - (stage.o.depth || 8) : null;
    if (cross.length || stage) {
      const zs = cross.map((r) => r.p.z).concat(front, back ?? front);
      line([new THREE.Vector3(colX, y0, Math.min(...zs)), new THREE.Vector3(colX, y0, Math.max(...zs))]);
      line([new THREE.Vector3(colX - 0.25, y0, front), new THREE.Vector3(L, y0, front)]); // voorrand doortrekken
      label('voorrand', new THREE.Vector3(colX - 0.3, y0, front), 'axis left', 2);
      if (stage) { // achterrand van het toneel = diepte
        line([new THREE.Vector3(colX - 0.25, y0, back), new THREE.Vector3(L, y0, back)]);
        label(`achterrand toneel ${fmt(stage.o.depth || 8)} m`, new THREE.Vector3(colX - 0.3, y0, back), 'axis left', 2);
      }
      cross.forEach((r) => {
        const dz = front - r.p.z;
        const nm = r.o.name || (r.o.type === 'truss' ? 'Truss' : 'Trekstang');
        const x0 = Math.min(r.a.x, r.b.x);
        line([new THREE.Vector3(colX - 0.12, y0, r.p.z), new THREE.Vector3(colX + 0.12, y0, r.p.z)]);
        line([new THREE.Vector3(colX, y0, r.p.z), new THREE.Vector3(x0, y0, r.p.z)], true); // hulplijn naar de truss
        const txt = Math.abs(dz) < 0.05 ? `${nm} op de voorrand` : `${nm} ${fmt(Math.abs(dz))} m${dz < 0 ? ' vóór' : ''}`;
        label(txt, new THREE.Vector3(colX - 0.3, y0, r.p.z), 'dim left', 1);
      });
    }
    // Trussen in de diepte (zijbuizen): afstand tot de hartlijn, op de hoogte van hun midden
    rigs.filter((r) => r.deep).forEach((r) => {
      const nm = r.o.name || (r.o.type === 'truss' ? 'Truss' : 'Trekstang');
      // maatlijn bij het achterste uiteinde: het midden van het toneel staat al vol
      const xx = (r.a.x + r.b.x) / 2, z = Math.min(r.a.z, r.b.z) + 0.4;
      if (Math.abs(xx - cx) < 0.05) { label(`${nm} op de hartlijn`, new THREE.Vector3(xx, y0, z), 'dim', 1); return; }
      const yy = inStage(cx, z) ? stageTop + 0.012 : y0;
      const a = new THREE.Vector3(cx, yy, z), b = new THREE.Vector3(xx, yy, z);
      line([a, b]);
      const t = Z.clone().multiplyScalar(0.18);
      line([a.clone().sub(t), a.clone().add(t)]); line([b.clone().sub(t), b.clone().add(t)]);
      label(`${nm} ${fmt(Math.abs(xx - cx))} m van hart`, a.clone().lerp(b, 0.72), 'dim', 1); // naar buiten, zodat links en rechts niet botsen
    });
  },

  // Vloermaten mogen niet over elkaar (of over de trussnamen) vallen: schuif een label omhoog/omlaag
  // naar de eerste vrije plek. Wordt aangeroepen nadat de HTML-labels hun plek hebben gekregen.
  _declutterFloorDims() {
    const G = this.floorDims;
    if (!G || !G.children.length) return;
    // te verschuiven: de vloermaten en de naamlabels van trussen/toneel (anders staan die in 3D op elkaar)
    const els = [];
    G.traverse((x) => { if (x.isCSS2DObject && x.element.style.display !== 'none') els.push({ el: x.element.firstChild, prio: x.userData.prio || 1 }); });
    for (const v of this.views.values()) {
      const el = v.dimEl;
      if (el && el.isConnected && el.style.display !== 'none' && el.textContent) els.push({ el: el.firstElementChild || el, prio: 0 });
    }
    // eerst alles lezen (één keer opmaak), dan pas schrijven
    const items = els.map((it) => {
      const b = it.el.getBoundingClientRect(), d0 = it.el._dy || 0; // plek zonder de vorige verschuiving
      return { ...it, r: { left: b.left, right: b.right, width: b.width, height: b.height, top: b.top - d0, bottom: b.bottom - d0 } };
    }).filter((i) => i.r.width)
      .sort((a, b) => b.prio - a.prio || a.r.top - b.r.top);
    const placed = [];
    for (const it of items) {
      // kleinste verschuiving: eerst omlaag tot net onder wat in de weg zit (zo blijft de volgorde van achter
      // naar voor), lukt dat niet binnen een paar regels, dan omhoog
      const H = it.r.height;
      const blocker = (dy) => placed.find((p) => it.r.left < p.r + 2 && it.r.right > p.l - 2 && it.r.top + dy < p.b + 1 && it.r.bottom + dy > p.t - 1);
      let dy = 0, ok = false;
      for (let k = 0; k < 12; k++) { const bl = blocker(dy); if (!bl) { ok = true; break; } dy = bl.b + 1 - it.r.top; if (dy > 5 * H) break; }
      if (!ok) {
        dy = 0;
        for (let k = 0; k < 12; k++) { const bl = blocker(dy); if (!bl) { ok = true; break; } dy = bl.t - 1 - it.r.bottom; if (dy < -5 * H) break; }
      }
      if (!ok) dy = 0;
      it.el.style.opacity = ok ? '' : '0.35';
      it.el.style.translate = dy ? `0 ${Math.round(dy)}px` : ''; // los van transform, die zet de labelrenderer
      it.el._dy = Math.round(dy);
      placed.push({ l: it.r.left, r: it.r.right, t: it.r.top + it.el._dy, b: it.r.bottom + it.el._dy });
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
  // M of de knop Meten: meetstand aan. Klik punt 1 en punt 2; de meting blijft staan en je kunt
  // meteen de volgende meten. Vastklikken op lampen en truss-punten (uiteinden/midden), Shift = recht
  // (alleen links-rechts, voor-achter of hoogte), Alt = niet vastklikken. Esc stopt, nog eens Esc wist.
  toggleMeasure() {
    if (this.measure) this.endMeasure();
    else this.startMeasure();
  },
  startMeasure() {
    if (this.aimMode) this.endAim();
    this.measure = { points: [] };
    this.renderer.domElement.classList.add('aiming');
    this._updateMeasureHint();
    emit('measure', true);
  },
  endMeasure({ keep = true } = {}) {
    this.measure = null;
    this._disposeMeasureVisual(this._measLive); this._measLive = null;
    this._snapMark.visible = false;
    this.renderer.domElement.classList.remove('aiming');
    if (!keep) this.clearMeasurements();
    this._updateMeasureHint();
    emit('measure', false);
  },
  clearMeasurements() {
    this.measurements.forEach((m) => this._disposeMeasureVisual(m));
    this.measurements = [];
    this._updateMeasureHint();
  },
  hasMeasurements() { return this.measurements.length > 0 || !!this._measLive; },
  // Esc: eerst het halve meetpunt weg, dan de meetstand uit, dan de metingen wissen
  measureEscape() {
    if (this.measure && this.measure.points.length) {
      this.measure.points = [];
      this._disposeMeasureVisual(this._measLive); this._measLive = null;
      this._updateMeasureHint();
      return true;
    }
    if (this.measure) { this.endMeasure(); return true; }
    if (this.measurements.length) { this.clearMeasurements(); return true; }
    return false;
  },

  _updateMeasureHint() {
    const el = this._measureHint;
    if (!this.measure) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '';
    const step = this.measure.points.length ? 'Klik het tweede punt' : 'Klik het eerste punt';
    const b = document.createElement('b'); b.textContent = step;
    const t = document.createElement('span');
    t.textContent = 'vastklikken op lampen en truss-punten · ⇧ recht · ⌥ los · Esc stopt';
    el.append(b, t);
    if (this.measurements.length) {
      const c = document.createElement('button');
      c.className = 'btn sm ghost';
      c.textContent = `Wis ${this.measurements.length === 1 ? 'meting' : `${this.measurements.length} metingen`}`;
      c.addEventListener('click', (e) => { e.stopPropagation(); this.clearMeasurements(); });
      el.append(c);
    }
  },

  // Punten waar de meetlat op vastklikt: lampen, truss-/trekstanguiteinden en -midden, en eerdere meetpunten
  _snapPoints() {
    const out = [];
    const w = new THREE.Vector3();
    for (const v of this.views.values()) {
      const o = v.obj;
      if (!o || o.hidden) continue;
      if (o.type === 'fixture') {
        v.root.getWorldPosition(w);
        out.push({ p: w.clone(), name: `${o.fid != null ? `#${o.fid} ` : ''}${o.name || getType(o.typeId)?.name || 'Lamp'}` });
      } else if (o.type === 'truss' || o.type === 'pipe') {
        const half = (o.length || 3) / 2;
        const nm = o.name || (o.type === 'truss' ? 'Truss' : 'Trekstang');
        [[-half, 'links'], [0, 'midden'], [half, 'rechts']].forEach(([x, k]) => out.push({ p: v.root.localToWorld(new THREE.Vector3(x, 0, 0)), name: `${nm} · ${k}` }));
      }
    }
    for (const m of this.measurements) { out.push({ p: m.a.clone(), name: 'meetpunt' }, { p: m.b.clone(), name: 'meetpunt' }); }
    return out;
  },

  _findSnap(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bestD = SNAP_PX;
    const v = new THREE.Vector3();
    for (const s of this._snapPoints()) {
      v.copy(s.p).project(this.camera);
      if (v.z > 1 || v.z < -1) continue;
      const sx = (v.x + 1) / 2 * r.width, sy = (1 - v.y) / 2 * r.height;
      const d = Math.hypot(sx - mx, sy - my);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  },

  _measurePoint(e) {
    let p = null, snap = null;
    if (!e.altKey) snap = this._findSnap(e);
    if (snap) p = snap.p.clone();
    else {
      // klik op truss, toneel, vloer of object
      this.raycaster.setFromCamera(this._ndc(e), this.camera);
      const hits = this.raycaster.intersectObjects(this.pickables, false).filter((h) => h.object.visible !== false);
      p = hits.length ? hits[0].point.clone() : this._surfacePoint(e);
    }
    if (!p) return null;
    // Shift: recht meten, alleen langs de grootste richting
    const a = this.measure?.points[0];
    let axis = null;
    if (a && e.shiftKey) {
      const d = p.clone().sub(a);
      const ax = Math.abs(d.x), ay = Math.abs(d.y), az = Math.abs(d.z);
      if (ax >= ay && ax >= az) { p.y = a.y; p.z = a.z; axis = 'links-rechts'; }
      else if (ay >= az) { p.x = a.x; p.z = a.z; axis = 'hoogte'; }
      else { p.x = a.x; p.y = a.y; axis = 'voor-achter'; }
    }
    return { p, snap, axis };
  },

  _showSnap(r) {
    const m = this._snapMark;
    if (!r || !r.snap) { m.visible = false; return; }
    m.position.copy(r.p);
    m.element.innerHTML = '';
    const ring = document.createElement('i');
    const nm = document.createElement('span'); nm.textContent = r.snap.name;
    m.element.append(ring, nm);
    m.visible = true;
  },

  _measureClick(e) {
    const r = this._measurePoint(e);
    if (!r) return;
    const pts = this.measure.points;
    if (!pts.length) {
      pts.push(r.p);
      this._measLive = this._makeMeasureVisual();
      this._drawMeasure(this._measLive, r.p, r.p, r.axis);
    } else {
      const m = this._measLive;
      if (pts[0].distanceTo(r.p) > 0.001) {
        m.label.element.classList.add('done');
        this.measurements.push(m);
        this._drawMeasure(m, pts[0], r.p, r.axis);
      } else this._disposeMeasureVisual(m);
      this._measLive = null;
      this.measure.points = [];
    }
    this._updateMeasureHint();
  },
  _measureMove(e) {
    if (!this.measure) return;
    const r = this._measurePoint(e);
    this._showSnap(r);
    if (r && this.measure.points.length === 1 && this._measLive) this._drawMeasure(this._measLive, this.measure.points[0], r.p, r.axis);
  },

  _makeMeasureVisual() {
    const g = new THREE.Group();
    const lm = new THREE.LineBasicMaterial({ color: 0x5aa2ff, depthTest: false, transparent: true });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), lm);
    // hulplijnen: horizontaal stuk (over de vloerrichting) en verticaal stuk (hoogte)
    const hm = new THREE.LineDashedMaterial({ color: 0x9cc6ff, dashSize: 0.1, gapSize: 0.07, depthTest: false, transparent: true, opacity: 0.75 });
    const legs = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), hm);
    [line, legs].forEach((l) => { l.renderOrder = 30; l.frustumCulled = false; l.raycast = () => {}; });
    const dots = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: 0x5aa2ff, depthTest: false }));
      m.renderOrder = 31; m.raycast = () => {}; return m;
    });
    const el = document.createElement('div'); el.className = 'measure-label';
    const label = new CSS2DObject(el);
    g.add(line, legs, ...dots, label);
    this.scene.add(g);
    const vis = { group: g, line, legs, dots, label, a: new THREE.Vector3(), b: new THREE.Vector3() };
    return vis;
  },
  _disposeMeasureVisual(m) {
    if (!m) return;
    m.label.removeFromParent(); // haalt ook het HTML-label weg
    m.group.removeFromParent();
    m.group.traverse((x) => { x.geometry?.dispose?.(); x.material?.dispose?.(); });
  },
  _drawMeasure(m, a, b, axis) {
    m.a.copy(a); m.b.copy(b);
    const pos = m.line.geometry.attributes.position;
    pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, b.x, b.y, b.z); pos.needsUpdate = true;
    m.dots[0].position.copy(a); m.dots[1].position.copy(b);
    const d = a.distanceTo(b);
    const hz = Math.hypot(b.x - a.x, b.z - a.z), vt = Math.abs(b.y - a.y);
    m.dots[1].visible = d > 0.001;
    m.line.visible = d > 0.001;
    // hulplijnen alleen als de meting schuin is
    const lp = m.legs.geometry.attributes.position;
    const lo = a.y <= b.y ? a : b, hi = a.y <= b.y ? b : a;
    lp.setXYZ(0, lo.x, lo.y, lo.z); lp.setXYZ(1, hi.x, lo.y, hi.z); lp.setXYZ(2, hi.x, hi.y, hi.z); lp.needsUpdate = true;
    m.legs.computeLineDistances();
    m.legs.visible = hz > 0.02 && vt > 0.02;
    m.label.position.copy(a).add(b).multiplyScalar(0.5);
    const el = m.label.element;
    el.innerHTML = '';
    const big = document.createElement('b'); big.textContent = `${fmt(d)} m`;
    const sub = document.createElement('span');
    sub.textContent = axis ? `recht · ${axis}` : `↔ ${fmt(hz)} vloer · ↕ ${fmt(vt)} hoogte`;
    el.append(big, sub);
    if (this.measurements.includes(m) || el.classList.contains('done')) {
      const x = document.createElement('button');
      x.className = 'measure-x'; x.title = 'Meting wissen'; x.textContent = '×';
      x.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      x.addEventListener('click', (ev) => { ev.stopPropagation(); this._removeMeasurement(m); });
      big.append(x);
    }
  },
  _removeMeasurement(m) {
    this.measurements = this.measurements.filter((x) => x !== m);
    this._disposeMeasureVisual(m);
    this._updateMeasureHint();
  },

  // ---------- positie-info tijdens verplaatsen ----------
  // Toont bij het slepen (en na pijltjestoetsen) waar het object staat en hoeveel het verschoven is.
  // Lamp aan een truss: plek vanaf links en rechts op die truss.
  _moveInfoText(id, startWorld) {
    const o = getObj(id);
    const v = this.views.get(id);
    if (!o || !v) return null;
    const lines = [];
    const wp = v.root.getWorldPosition(new THREE.Vector3());
    const pid = v.root.parent?.userData?.objId;
    const parent = pid && getObj(pid);
    const name = o.type === 'fixture' ? `${o.fid != null ? `#${o.fid} ` : ''}${o.name || getType(o.typeId)?.name || 'Lamp'}` : (o.name || '');
    if (state.tool === 'rotate') {
      const e = new THREE.Euler().setFromQuaternion(v.root.quaternion, 'YXZ');
      const d = (r) => `${Math.round(r * 180 / Math.PI)}°`;
      lines.push(['Draaien', `X ${d(e.x)} · Y ${d(e.y)} · Z ${d(e.z)}`]);
    } else if (parent && (parent.type === 'truss' || parent.type === 'pipe')) {
      const L = parent.length || 3;
      const x = v.root.position.x;
      lines.push([`Op ${parent.name || (parent.type === 'truss' ? 'truss' : 'trekstang')}`, `${fmt(x + L / 2)} m vanaf links · ${fmt(L / 2 - x)} m vanaf rechts`]);
      if (startWorld) {
        const pv = this.views.get(parent.id);
        const sx = pv ? pv.root.worldToLocal(startWorld.clone()).x : x;
        lines.push(['Verschoven', `${sfmt(x - sx)} m`]);
      }
    } else {
      lines.push(['Positie', `${fmt(wp.x)} links-rechts · ${fmt(wp.y)} hoog · ${fmt(wp.z)} voor-achter`]);
      if (startWorld) {
        const d = wp.clone().sub(startWorld);
        lines.push(['Verschoven', `${fmt(d.length())} m (${sfmt(d.x)} · ${sfmt(d.y)} · ${sfmt(d.z)})`]);
      }
    }
    return { name, lines, wp };
  },
  _renderMoveInfo(info, extra = 0) {
    const el = this._moveInfo.element;
    el.innerHTML = '';
    if (info.name || extra) {
      const t = document.createElement('div'); t.className = 'mi-title';
      t.textContent = info.name + (extra ? ` + ${extra} andere` : '');
      el.append(t);
    }
    for (const [k, val] of info.lines) {
      const r = document.createElement('div');
      const kk = document.createElement('span'); kk.textContent = k;
      const vv = document.createElement('b'); vv.textContent = val;
      r.append(kk, vv); el.append(r);
    }
    this._moveInfo.position.copy(info.wp);
    this._moveInfo.visible = true;
  },
  _moveInfoStart() {
    clearTimeout(this._moveInfoT);
    const first = this._moving?.[0];
    if (!first) return;
    this._moveStartWorld = first.pos.clone();
    this._moveGhost.position.copy(first.pos);
    this._moveInfoUpdate();
  },
  _moveInfoUpdate() {
    const first = this._moving?.[0];
    if (!first) return;
    const info = this._moveInfoText(first.id, this._moveStartWorld);
    if (!info) return;
    this._renderMoveInfo(info, this._moving.length - 1);
    this._labelsDirty = true; // lampnummers lopen mee
    const moved = state.tool !== 'rotate' && info.wp.distanceTo(this._moveStartWorld) > 0.005;
    this._moveGhost.visible = moved;
    this._moveTrail.visible = moved;
    if (moved) {
      const a = this._moveTrail.geometry.attributes.position;
      a.setXYZ(0, this._moveStartWorld.x, this._moveStartWorld.y, this._moveStartWorld.z);
      a.setXYZ(1, info.wp.x, info.wp.y, info.wp.z);
      a.needsUpdate = true;
      this._moveTrail.computeLineDistances();
    }
  },
  _moveInfoEnd(delay = 1400) {
    clearTimeout(this._moveInfoT);
    this._moveInfoT = setTimeout(() => {
      this._moveInfo.visible = false; this._moveTrail.visible = false; this._moveGhost.visible = false;
      this._labelsDirty = true;
    }, delay);
  },
  // na een verschuiving met de pijltjes even laten zien waar het object nu staat
  flashMoveInfo(ids) {
    const id = ids?.[0];
    if (!id) return;
    clearTimeout(this._moveInfoT);
    requestAnimationFrame(() => {
      const info = this._moveInfoText(id, null);
      if (!info) return;
      this._renderMoveInfo(info, ids.length - 1);
      this._moveTrail.visible = false; this._moveGhost.visible = false;
      this._labelsDirty = true;
      this._moveInfoEnd(1600);
    });
  },
};
