// RigView – Scène-synchronisatie: ontwerpobjecten ↔ 3D-objecten, labels.
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { state, on, emit, getObj, getType, select, commit, patchConflicts } from '../core/store.js';
import { fixtureOutput } from '../core/dmx.js';
import { isMoving } from '../core/library.js';
import { builders, buildFixture } from './builders.js';
import { createBeam, createPool, glowTexture } from './beam.js';
import { DEG, QUALITY } from './constants.js';

export const viewsMethods = {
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
  },

  onObjectPatch(id, patch) {
    const o = getObj(id);
    if (!o) return;
    const GEO = ['typeId', 'hang', 'length', 'size', 'style', 'color', 'width', 'depth', 'height', 'thickness', 'diameter', 'brightness', 'rows', 'rowDepth', 'rise', 'seatWidth', 'aisle', 'scale', 'unit', 'zUp', 'center', 'modelKey', '__reload'];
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
  },

  _markChildren(id) {
    for (const c of state.doc.objects) if (c.parent === id) { const v = this.views.get(c.id); if (v) v.dirtyBeam = true; this._markChildren(c.id); }
  },

  _applyTransform(obj3d, o) {
    obj3d.position.set(...o.position);
    obj3d.rotation.set(o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG, 'YXZ');
    obj3d.visible = o.hidden !== true;
  },

  _disposeView(id, v) {
    if (v.label) { v.label.element.remove(); }
    if (v.dimEl) v.dimEl.remove(); // maatlabel (CSS2D haalt het element zelf niet uit de pagina)
    // kinderen niet weggooien, enkel ontkoppelen (worden apart opnieuw gehangen)
    for (const ch of [...v.root.children]) if (ch.userData.objId && ch.userData.objId !== id) this.world.attach(ch);
    v.root.parent && v.root.parent.remove(v.root);
    v.root.traverse((m) => { if (m.isMesh && m.geometry && !m.userData.isBeam && m.geometry !== v.sharedGeo) m.geometry.dispose?.(); });
    if (v.beam) v.beam.material.dispose();
    if (v.pool) { this.scene.remove(v.pool); v.pool.geometry.dispose(); v.pool.material.dispose(); }
    if (v.glow) v.glow.material.dispose();
    if (v.lensMat) v.lensMat.dispose();
    if (v.focusLine) { this.scene.remove(v.focusLine); v.focusLine.geometry.dispose(); }
    for (const sv of v.subs || []) {
      sv.beam.material.dispose(); this.scene.remove(sv.pool); sv.pool.geometry.dispose(); sv.pool.material.dispose();
      sv.glow.material.dispose(); sv.lensMat.dispose();
      if (sv.focusLine) { this.scene.remove(sv.focusLine); sv.focusLine.geometry.dispose(); }
    }
    this.views.delete(id);
  },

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
    this._addDimLabel(view);
  },

  _buildFixtureView(o) {
    const type = getType(o.typeId);
    const f = buildFixture(o, type);
    const beam = createBeam();
    beam.userData.objId = o.id;
    // bundel niet mee laten schalen met het model (lengtes zijn in meters)
    beam.scale.setScalar(1 / (f.modelScale || 1));
    f.emitter.add(beam);
    beam.raycast = () => {};

    // lichtvlek op het oppervlak (met gobo), los in de wereld
    const pool = createPool();
    pool.userData.objId = o.id;
    pool.visible = false;
    this.scene.add(pool);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    glow.scale.setScalar(f.glowR || f.lensR * 6);
    glow.raycast = () => {};
    glow.renderOrder = 11;
    f.emitter.add(glow);

    // ruim, onzichtbaar klikvak om de hele lamp: makkelijk aanklikken, ook als hij klein in beeld is
    {
      f.root.updateMatrixWorld(true);
      const bb = new THREE.Box3();
      for (const n of [f.mount]) n.traverse((m) => { if (m.isMesh && !m.userData.isBeam) bb.expandByObject(m); });
      if (!bb.isEmpty()) {
        const inv = new THREE.Matrix4().copy(f.root.matrixWorld).invert();
        bb.applyMatrix4(inv);
        const sz = bb.getSize(new THREE.Vector3()).multiplyScalar(1.25).max(new THREE.Vector3(0.25, 0.25, 0.25));
        const pick = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), new THREE.MeshBasicMaterial({ visible: false }));
        bb.getCenter(pick.position);
        pick.userData.pickOnly = true; pick.userData.fixturePick = true;
        f.root.add(pick);
      }
    }

    // label (klikbaar: selecteren, rechtermuis = menu)
    const div = document.createElement('div');
    div.className = 'fx-label';
    div.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button === 2 || (e.ctrlKey && /mac/i.test(navigator.platform))) return;
      select(o.id, { toggle: e.shiftKey || e.metaKey });
      // nummer vastpakken en slepen = lamp verplaatsen (handig in het bovenaanzicht, waar het nummer op de lamp ligt)
      if (e.button === 0 && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && state.tool === 'move' && !o.locked && !this.measure && !this.aimMode) {
        this._objDrag = { id: o.id, x: e.clientX, y: e.clientY, started: false, pointerId: e.pointerId };
        this.orbit.enabled = false;
        try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* knop al los */ }
      }
    });
    div.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!state.selection.includes(o.id)) select(o.id);
      emit('context-menu', { x: e.clientX, y: e.clientY });
    });
    div.addEventListener('dblclick', (e) => { e.stopPropagation(); this.frameObjects([o.id]); });
    const label = new CSS2DObject(div);
    label.position.set(0, 0, 0);
    f.root.add(label);

    // meerdere losse koppen (Compar Kit JR): kop 1 is de fixture zelf, kop 2..n krijgen een eigen
    // bundel, lichtvlek en gloed (zelfde velden als een view, zodat de render-code ze gewoon meeneemt)
    const subs = (f.heads || []).slice(1).map((hd, i) => {
      const b = createBeam(); b.userData.objId = o.id; b.scale.setScalar(1 / (f.modelScale || 1)); b.raycast = () => {};
      hd.emitter.add(b);
      const pl = createPool(); pl.userData.objId = o.id; pl.visible = false; this.scene.add(pl);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      gl.scale.setScalar(f.glowR || hd.lensR * 6); gl.raycast = () => {}; gl.renderOrder = 11; hd.emitter.add(gl);
      return { ...hd, mount: f.mount, root: f.root, modelScale: f.modelScale, headIndex: i + 1, obj: o, type, beam: b, pool: pl, glow: gl, goboAngle: 0,
        moving: false, dirtyBeam: true, lastDir: new THREE.Vector3(), beamLen: 10, out: { intensity: 0, color: new THREE.Color(), beam: 20 } };
    });

    return {
      ...f, obj: o, type, beam, pool, goboAngle: 0, glow, label, labelEl: div, subs, headIndex: f.heads ? 0 : null,
      moving: isMoving(type), dirtyBeam: true,
      lastDir: new THREE.Vector3(), beamLen: 10, out: { intensity: 0, color: new THREE.Color(), beam: 20 },
    };
  },

  _refreshLists() {
    this._solidsVersion = (this._solidsVersion || 0) + 1; // bundels opnieuw laten meten
    this.solids = [];
    this.pickables = [];
    for (const v of this.views.values()) {
      v.root.traverse((m) => {
        if (!m.isMesh) return;
        if (m.userData.solid && m.visible !== false) this.solids.push(m);
        if (!m.userData.isBeam) this.pickables.push(m);
      });
    }
  },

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
    this._updateDims();
  },
};
