// RigView – Selecteren, klikken, rechthoek-selectie, richten en verplaatsen/draaien.
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { state, on, emit, getObj, getType, select, commit, patchConflicts } from '../core/store.js';
import { fixtureOutput } from '../core/dmx.js';
import { isMoving, aimsTiltOnly } from '../core/library.js';
import { builders, buildFixture } from './builders.js';
import { createBeam, glowTexture } from './beam.js';
import { DEG, QUALITY } from './constants.js';

const IS_MAC = /mac/i.test(navigator.platform || navigator.userAgent);

export const selectionMethods = {
  _initEvents() {
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.container);
    this.resize();

    const el = this.renderer.domElement;
    let down = null;
    // Rechthoek-selectie: ⌘/Ctrl + slepen
    let box = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && (IS_MAC ? e.metaKey : (e.metaKey || e.ctrlKey)) && !this.transform.axis) {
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
    // Lamp direct slepen (gereedschap Verplaatsen): pak de lamp vast en sleep hem langs zijn truss,
    // naar een andere truss, of (losse lamp) over de vloer. Slepen op een lege plek draait de camera.
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || state.tool !== 'move' || this.measure || this.aimMode) return;
      const id = this._pick(e);
      const o = id && getObj(id);
      if (!o || o.type !== 'fixture' || o.locked) return;
      // pijl van de geselecteerde lamp onder de muis: die gaat voor, behalve als je een andere (niet geselecteerde) lamp vastpakt
      if (this.transform.axis && state.selection.includes(id)) return;
      if (this.transform.axis) this.transform.enabled = false; // pijlen even uit, anders verschuift de geselecteerde lamp
      this.orbit.enabled = false;
      this._objDrag = { id, x: e.clientX, y: e.clientY, started: false, pointerId: e.pointerId };
    }, true);
    el.addEventListener('pointermove', (e) => {
      const d = this._objDrag;
      if (!d) return;
      if (!d.started) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
        d.started = true;
        try { el.setPointerCapture(d.pointerId); } catch { /* al losgelaten */ }
        this._startObjDrag(d);
      }
      this._moveObjDrag(d, e);
    });
    const endDrag = (e) => {
      const d = this._objDrag;
      if (!d) return;
      this._objDrag = null;
      this.orbit.enabled = true;
      if (state.tool !== 'select') this.transform.enabled = true;
      if (d.started) { this._endObjDrag(d); down = null; }
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button }; });
    el.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 5 && down.b === 0 && !(IS_MAC && e.ctrlKey) && !this.transform.dragging) this._click(e);
      down = null;
    });
    el.addEventListener('dblclick', (e) => {
      const hit = this._pick(e);
      if (hit) this.frameObjects([hit]);
    });
    el.addEventListener('pointermove', (e) => {
      this._measureMove(e);
      if (this.aimMode) {
        const p = this._surfacePoint(e);
        this.focusMarker.visible = !!p;
        if (p) this.focusMarker.position.copy(p).add(new THREE.Vector3(0, 0.01, 0));
      }
    });
  },

  // ---------- selectie & picking ----------
  _ndc(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  },

  _pick(e) {
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    // Onzichtbare klikvakken (truss/trekstang) en grote vlakken (toneel, vloer, wand) mogen een
    // fixture die ervoor/erop staat nooit 'opslokken': een fixture binnen 0,6 m achter zo'n treffer wint.
    let fallback = null, fbDist = 0;
    for (const h of hits) {
      const id = h.object.userData.objId;
      const o = id && getObj(id);
      if (!o || o.locked || o.hidden) continue;
      if (o.type === 'fixture') {
        if (!fallback || h.distance - fbDist < 0.6) return id;
        break;
      }
      if (!fallback) { fallback = id; fbDist = h.distance; if (!h.object.userData.pickOnly && !['stage', 'floor', 'wall', 'box', 'screen'].includes(o.type)) break; }
    }
    return fallback;
  }
  ,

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
  ,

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
  },

  _click(e) {
    if (this.measure) { this._measureClick(e); return; }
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
  },

  startAim(cb) {
    if (this.measure) this.endMeasure();
    this.aimMode = cb;
    this.renderer.domElement.classList.add('aiming');
    emit('aim', true);
  },

  endAim() {
    this.aimMode = null;
    this.focusMarker.visible = false;
    this.renderer.domElement.classList.remove('aiming');
    emit('aim', false);
  },

  onSelection() {
    const sel = state.selection.filter((id) => this.views.has(id) && !getObj(id)?.locked);
    // alleen echte onderdelen omlijnen (geen bundels/lichtvlekken: die worden in de shader vervormd
    // en zouden anders als grote ring om de lamp verschijnen), en geen onderliggende fixtures
    const outlined = [];
    sel.forEach((id) => {
      const v = this.views.get(id);
      const base = v.obj.type === 'fixture' ? v.mount : v.root;
      base.traverse((m) => {
        if (!m.isMesh || m.userData.isBeam || m.userData.pickOnly) return;
        if (m.userData.objId && m.userData.objId !== id) return;
        outlined.push(m);
      });
    });
    this.outline.selectedObjects = outlined;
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
  },

  setTool(tool) {
    state.tool = tool;
    const t = this.transform;
    if (tool === 'select') { t.enabled = false; t.getHelper().visible = false; return; }
    t.enabled = true;
    t.getHelper().visible = !!t.object;
    t.setMode(tool === 'rotate' ? 'rotate' : 'translate');
    // Lampen aan een truss/trekstang schuiven alleen langs die truss: één pijl, in de richting van de truss.
    const rig = tool === 'move' && this._sharedRig();
    t.setSpace(tool === 'rotate' || rig ? 'local' : 'world');
    t.showX = true; t.showY = !rig; t.showZ = !rig;
    // balken aan een truss draaien alleen rond hun eigen lengteas (kantelen), niet scheef of rond
    if (tool === 'rotate' && this._sharedRig() && state.selection.every((id) => aimsTiltOnly(getType(getObj(id)?.typeId)))) { t.showY = false; t.showZ = false; }
    if (rig && t.object === this.pivot) {
      this.pivot.quaternion.copy(this.views.get(rig).root.getWorldQuaternion(new THREE.Quaternion()));
      this.pivot.updateMatrixWorld();
    }
  },

  // Id van de truss/trekstang waar alle geselecteerde lampen aan hangen (anders null)
  _sharedRig() {
    const sel = state.selection.filter((id) => this.views.has(id) && !getObj(id)?.locked);
    if (!sel.length) return null;
    const p = getObj(sel[0])?.parent;
    const po = p && getObj(p);
    if (!po || (po.type !== 'truss' && po.type !== 'pipe') || !this.views.has(p)) return null;
    return sel.every((id) => getObj(id)?.type === 'fixture' && getObj(id).parent === p) ? p : null;
  },

  _beginTransform() {
    const sel = state.selection.filter((id) => this.views.has(id));
    // objecten waarvan een ouder ook geselecteerd is, niet apart bewegen
    this._moving = sel.filter((id) => { let p = getObj(id)?.parent; while (p) { if (sel.includes(p)) return false; p = getObj(p)?.parent; } return true; })
      .map((id) => {
        const r = this.views.get(id).root;
        return { id, root: r, pos: r.getWorldPosition(new THREE.Vector3()), quat: r.getWorldQuaternion(new THREE.Quaternion()) };
      });
    this._pivotStart = { pos: this.pivot.position.clone(), quat: this.pivot.quaternion.clone() };
    this._moveInfoStart();
  },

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
    // lampen aan een truss blijven binnen de lengte van die truss
    for (const m of this._moving || []) {
      const o = getObj(m.id), p = o?.parent && getObj(o.parent);
      if (!p || (p.type !== 'truss' && p.type !== 'pipe') || state.tool === 'rotate') continue;
      const half = (p.length || 3) / 2;
      m.root.position.x = Math.max(-half, Math.min(half, m.root.position.x));
    }
    for (const v of this.views.values()) v.dirtyBeam = true;
    this._moveInfoUpdate();
  },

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
    this._moveInfoEnd();
    commit(state.tool === 'rotate' ? 'Gedraaid' : 'Verplaatst', { structural: false });
  }
  ,

  // Wereldpositie van een object (voor eigenschappenpaneel)
  worldPosition(id) {
    const v = this.views.get(id);
    return v ? v.root.getWorldPosition(new THREE.Vector3()) : null;
  }
  ,

  // Pan/tilt (graden) die een fixture nodig heeft om naar een wereldpunt te wijzen
  aimAngles(id, point, { tiltOnly = false } = {}) {
    const v = this.views.get(id);
    if (!v) return null;
    v.root.updateMatrixWorld(true);
    const yokeWorld = v.yoke.getWorldPosition(new THREE.Vector3());
    const dirW = new THREE.Vector3(...point).sub(yokeWorld).normalize();
    const mq = v.mount.getWorldQuaternion(new THREE.Quaternion()).invert();
    const d = dirW.applyQuaternion(mq);
    // balk: niet draaien (pan 0), alleen kantelen rond de lengteas van de balk
    if (tiltOnly) return { pan: 0, tilt: Math.atan2(d.z, d.y) / DEG };
    const tilt = Math.acos(Math.max(-1, Math.min(1, d.y)));
    const pan = Math.atan2(d.x, d.z);
    return { pan: pan / DEG, tilt: tilt / DEG };
  }
  ,

  // ---------- lamp direct slepen ----------
  _startObjDrag(d) {
    const sel = state.selection.includes(d.id) ? state.selection : [d.id];
    if (!state.selection.includes(d.id)) select(d.id);
    const o = getObj(d.id);
    const v = this.views.get(d.id);
    // andere geselecteerde lampen op dezelfde truss schuiven mee (zelfde afstand)
    d.group = o.parent ? sel.filter((id) => id !== d.id && getObj(id)?.type === 'fixture' && getObj(id).parent === o.parent && !getObj(id).locked) : [];
    d.startX = { [d.id]: v.root.position.x };
    d.group.forEach((id) => { d.startX[id] = this.views.get(id).root.position.x; });
    d.origParent = o.parent || null;
    d.rig = o.parent || null;
    this.transform.detach();
    this._moving = [{ id: d.id, root: v.root, pos: v.root.getWorldPosition(new THREE.Vector3()), quat: v.root.getWorldQuaternion(new THREE.Quaternion()) }];
    this._moveInfoStart();
    this.renderer.domElement.classList.add('dragging-obj');
  },

  _moveObjDrag(d, e) {
    const v = this.views.get(d.id);
    const o = getObj(d.id);
    const s = state.doc.settings;
    const step = s.snap ? (s.snapMove || 0.05) : 0;
    const q = (x) => (step ? Math.round(x / step) * step : x);
    let at = this.placementAt(e.clientX, e.clientY);
    // hangende lamp: staat de muis niet boven een andere truss (bv. op de lamp zelf, onder de truss),
    // dan volgt de lamp de muis langs zijn eigen truss. Verhangen gebeurt alleen boven een andere truss.
    // Kom je onderweg langs een andere truss en ga je er weer af, dan gaat de lamp terug naar zijn eigen truss.
    // Blijft de muis vlak bij de eigen truss (of de lamp eronder), dan telt een truss die ervoor of erachter
    // in beeld staat niet: pas als je duidelijk naar een andere truss gaat, wordt de lamp verhangen.
    if (d.origParent) {
      const lx = this._alongRig(d.origParent, e);
      if (lx != null && (!at?.rigId || at.rigId === d.origParent || this._nearRig(d.origParent, lx, e) < 45)) at = { rigId: d.origParent, local: { x: lx } };
    }
    if (at?.rigId) {
      const rv = this.views.get(at.rigId);
      const rig = getObj(at.rigId);
      const half = (rig.length || 3) / 2;
      const x = Math.max(-half, Math.min(half, q(at.local.x)));
      if (v.root.parent !== rv.root) {
        rv.root.add(v.root);
        if (at.rigId === d.origParent) { this._applyTransform(v.root, getObj(d.id)); v.root.position.x = x; }
        else { v.root.rotation.set(0, 0, 0); v.root.position.set(x, rv.root.userData.hangY ?? -0.15, 0); }
      }
      else v.root.position.x = x; // zelfde truss: hoogte/afstand van de lamp blijven zoals ze zijn
      d.rig = at.rigId;
      // meeschuivende lampen: zelfde verschuiving langs dezelfde truss
      if (d.rig === d.origParent) {
        const dx = x - d.startX[d.id];
        d.group.forEach((id) => { const gv = this.views.get(id); gv.root.position.x = Math.max(-half, Math.min(half, d.startX[id] + dx)); gv.dirtyBeam = true; });
      } else d.group.forEach((id) => { this.views.get(id).root.position.x = d.startX[id]; }); // naar andere truss: alleen deze lamp
    } else if (!d.origParent) {
      // losse lamp: horizontaal schuiven op zijn eigen hoogte (staat hij op de vloer, dan blijft hij daar)
      if (v.root.parent !== this.world) { this.world.add(v.root); v.root.position.copy(this._moving[0].pos); v.root.quaternion.copy(this._moving[0].quat); }
      this.raycaster.setFromCamera(this._ndc(e), this.camera);
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -v.root.position.y), pt)) {
        v.root.position.x = q(pt.x); v.root.position.z = q(pt.z);
      }
      d.rig = null;
    }
    // hangende lamp boven een lege plek: blijft op zijn laatste plek (niet per ongeluk loskoppelen)
    for (const x of this.views.values()) x.dirtyBeam = true;
    this._moveInfoUpdate();
  },

  // Plek langs een truss (lokale x) die het dichtst bij de muisstraal ligt
  _alongRig(rigId, e) {
    const rv = this.views.get(rigId);
    if (!rv) return null;
    rv.root.updateMatrixWorld(true);
    const o = rv.root.getWorldPosition(new THREE.Vector3());
    const u = new THREE.Vector3(1, 0, 0).transformDirection(rv.root.matrixWorld);
    this.raycaster.setFromCamera(this._ndc(e), this.camera);
    const r = this.raycaster.ray;
    const w0 = o.clone().sub(r.origin);
    const b = u.dot(r.direction), dd = u.dot(w0), ee = r.direction.dot(w0);
    const den = 1 - b * b;
    if (den < 1e-4) return null; // kijkrichting langs de truss: geen zinnige plek
    const t = (b * ee - dd) / den;
    return rv.root.worldToLocal(o.addScaledVector(u, t)).x;
  },

  // Afstand in pixels van de muis tot de truss op plek lx, inclusief de ruimte waar de lamp onder hangt
  _nearRig(rigId, lx, e) {
    const rv = this.views.get(rigId);
    const r = this.renderer.domElement.getBoundingClientRect();
    const toScr = (y) => { const w = rv.root.localToWorld(new THREE.Vector3(lx, y, 0)).project(this.camera); return [(w.x + 1) / 2 * r.width + r.left, (1 - w.y) / 2 * r.height + r.top]; };
    const [ax, ay] = toScr(0.15), [bx, by] = toScr(-0.7);
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((e.clientX - ax) * dx + (e.clientY - ay) * dy) / L2));
    return Math.hypot(e.clientX - (ax + t * dx), e.clientY - (ay + t * dy));
  },

  _endObjDrag(d) {
    const o = getObj(d.id);
    const v = this.views.get(d.id);
    this.renderer.domElement.classList.remove('dragging-obj');
    this._moving = null;
    this._moveInfoEnd();
    if (!o || !v) return;
    const p = v.root.position;
    if (d.rig !== d.origParent) {
      o.parent = d.rig;
      o.position = [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)];
      if (d.rig) { o.rotation = [0, 0, 0]; o.hang = true; }
      emit('doc', { reason: 'reparent' });
      const rig = d.rig && getObj(d.rig);
      commit(rig ? `Verhangen naar ${rig.name || 'truss'}` : 'Verplaatst');
    } else {
      o.position = [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)];
      emit('object', { id: d.id, patch: { position: o.position } });
      for (const id of d.group) {
        const g = getObj(id), gp = this.views.get(id).root.position;
        g.position = [+gp.x.toFixed(3), g.position[1], g.position[2]];
        emit('object', { id, patch: { position: g.position } });
      }
      commit('Verplaatst', { structural: false });
    }
    this.onSelection();
  },
};
