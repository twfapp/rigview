// RigView – Ophangen aan truss/trekstang, loskoppelen en truss vullen.
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../../core/store.js';
import { isMoving } from '../../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../../ui/dom.js';
import { ctx } from '../context.js';
import { defaultFocus, autoAddress } from './place.js';
const DEG = Math.PI / 180;

export function reparent(ids, parentId) {
  for (const id of ids) {
    const o = getObj(id);
    const v = ctx.viewport.views.get(id);
    if (!o || !v || id === parentId) continue;
    v.root.updateMatrixWorld(true);
    const wp = v.root.getWorldPosition(new THREE.Vector3());
    const wq = v.root.getWorldQuaternion(new THREE.Quaternion());
    if (parentId) {
      const pv = ctx.viewport.views.get(parentId);
      const p = getObj(parentId);
      pv.root.updateMatrixWorld(true);
      const local = pv.root.worldToLocal(wp.clone());
      const half = (p.length || 3) / 2;
      o.parent = parentId;
      o.position = [+Math.max(-half + 0.1, Math.min(half - 0.1, local.x)).toFixed(3), pv.root.userData.hangY ?? -0.15, 0];
      o.rotation = [0, 0, 0];
      if (o.type === 'fixture') o.hang = true;
    } else {
      const e = new THREE.Euler().setFromQuaternion(wq, 'YXZ');
      o.parent = null;
      o.position = wp.toArray().map((x) => +x.toFixed(3));
      o.rotation = [e.x / DEG, e.y / DEG, e.z / DEG].map((x) => +x.toFixed(2));
    }
  }
  emit('doc', { reason: 'reparent' });
  commit(parentId ? 'Opgehangen' : 'Losgekoppeld');
}

export function fillTruss(rigId) {
  const rig = getObj(rigId);
  const L = rig.length || 6;
  let typeId = [...state.types.keys()].includes(state.lastFillType) ? state.lastFillType : 'gen-wash-14';
  let count = Math.max(2, Math.round(L / 1.5)), margin = 0.5, fid = nextFid();
  let patch = true;
  const { universe } = autoAddress(typeId);
  let uni = universe, addr = findFreeAddress(universe, getType(typeId).channels.length, 1) || 1;
  const typeSel = h('select', { class: 'inp', onchange: (e) => (typeId = e.target.value) },
    ...[...state.types.values()].map((t) => h('option', { value: t.id, selected: t.id === typeId }, t.name)));
  const r = (l, c) => h('div', { class: 'row' }, h('label', {}, l), h('div', {}, c));
  modal({
    title: `Vul ${rig.name || 'truss'} met fixtures`,
    body: h('div', {},
      r('Fixture', typeSel),
      r('Aantal', numInput({ value: count, decimals: 0, step: 1, min: 1, max: 60, onChange: (v) => (count = Math.round(v)) })),
      r('Afstand tot uiteinden', numInput({ value: margin, unit: 'm', min: 0, max: L / 2, step: 0.05, onChange: (v) => (margin = v) })),
      r('Nummer vanaf', numInput({ value: fid, decimals: 0, step: 1, min: 1, onChange: (v) => (fid = Math.round(v)) })),
      h('div', { style: { height: '8px' } }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: patch, onchange: (e) => (patch = e.target.checked) }), 'Meteen patchen'),
      r('Universe', numInput({ value: uni, decimals: 0, step: 1, min: 1, onChange: (v) => (uni = Math.round(v)) })),
      r('Vanaf adres', numInput({ value: addr, decimals: 0, step: 1, min: 1, max: 512, onChange: (v) => (addr = Math.round(v)) })),
      h('p', { class: 'hint' }, `De fixtures worden gelijkmatig verdeeld over ${L} m.`)),
    actions: [{ label: 'Annuleren' }, { label: 'Toevoegen', primary: true, onClick: () => {
      state.lastFillType = typeId;
      const v = ctx.viewport.views.get(rigId);
      const span = L - margin * 2;
      const list = [];
      for (let i = 0; i < count; i++) {
        const x = count === 1 ? 0 : -span / 2 + (span * i) / (count - 1);
        list.push({ type: 'fixture', typeId, name: '', fid: fid + i, parent: rigId, hang: true, position: [+x.toFixed(3), v?.root.userData.hangY ?? -0.15, 0] });
      }
      const made = addObjects(list, { record: false });
      // richtpunt voor conventionele fixtures
      if (!isMoving(getType(typeId))) made.forEach((o) => { const wp = ctx.viewport.worldPosition(o.id); if (wp) o.focus = defaultFocus(wp); emit('object', { id: o.id, patch: { focus: o.focus } }); });
      if (patch) autoPatch(made.map((m) => m.id), uni, addr);
      else commit(`${count} fixtures toegevoegd`);
      select(made.map((m) => m.id));
      toast(`${count} fixtures op ${rig.name || 'truss'}`);
    } }],
  });
}
