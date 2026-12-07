// RigView – Nummeren, automatisch patchen en patchlijst exporteren.
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../../core/store.js';
import { isMoving } from '../../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../../ui/dom.js';
import { ctx } from '../context.js';
import { exportText, patchCsv } from '../../io/files.js';

export function renumber(ids, start) {
  const list = ids.map((id) => ({ id, p: ctx.viewport.worldPosition(id) })).filter((x) => x.p);
  list.sort((a, b) => (Math.round(b.p.z * 2) - Math.round(a.p.z * 2)) || (a.p.x - b.p.x));
  updateMany(list.map((l) => l.id), (o, i) => ({ fid: start + i }), { label: 'Hernummerd' });
  toast(`Genummerd ${start} t/m ${start + list.length - 1}`);
}

export function renumberDialog() {
  const fx = selectedObjs().filter((o) => o.type === 'fixture');
  if (!fx.length) return toast('Selecteer eerst fixtures');
  let start = Math.min(...fx.map((f) => f.fid || 1));
  modal({
    title: `${fx.length} fixtures hernummeren`,
    body: h('div', {},
      h('div', { class: 'row' }, h('label', {}, 'Vanaf nummer'), numInput({ value: start, decimals: 0, step: 1, min: 1, onChange: (v) => (start = Math.round(v)) })),
      h('p', { class: 'hint' }, 'Nummering van links naar rechts, van achter naar voor (zoals je ze vanuit de zaal ziet).')),
    actions: [{ label: 'Annuleren' }, { label: 'Hernummeren', primary: true, onClick: () => renumber(fx.map((f) => f.id), start) }],
  });
}

export function autoPatchDialog() {
  const sel = selectedObjs().filter((o) => o.type === 'fixture');
  let scope = sel.length ? 'sel' : 'unpatched';
  let uni = 1, addr = 1;
  const r = (l, c) => h('div', { class: 'row' }, h('label', {}, l), h('div', {}, c));
  modal({
    title: 'Automatisch patchen',
    body: h('div', {},
      r('Welke', h('select', { class: 'inp', onchange: (e) => (scope = e.target.value) },
        sel.length ? h('option', { value: 'sel', selected: true }, `Selectie (${sel.length})`) : null,
        h('option', { value: 'unpatched', selected: !sel.length }, 'Alle niet-gepatchte fixtures'),
        h('option', { value: 'all' }, 'Alle fixtures (opnieuw)'))),
      r('Universe', numInput({ value: uni, decimals: 0, step: 1, min: 1, onChange: (v) => (uni = Math.round(v)) })),
      r('Vanaf adres', numInput({ value: addr, decimals: 0, step: 1, min: 1, max: 512, onChange: (v) => (addr = Math.round(v)) })),
      h('p', { class: 'hint' }, 'Fixtures worden op fixturenummer gesorteerd en achter elkaar gepatcht. Bezette adressen worden overgeslagen; als een universe vol is gaat het verder in de volgende.')),
    actions: [{ label: 'Annuleren' }, { label: 'Patchen', primary: true, onClick: () => {
      let list = scope === 'sel' ? sel : scope === 'all' ? fixtures() : fixtures().filter((f) => !(f.universe && f.address));
      list = list.slice().sort((a, b) => (a.fid || 0) - (b.fid || 0));
      if (!list.length) return toast('Niets te patchen');
      autoPatch(list.map((f) => f.id), uni, addr);
      toast(`${list.length} fixtures gepatcht`);
    } }],
  });
}

export async function exportPatch() {
  const r = await exportText(`${state.doc.name || 'Ontwerp'} - patch.csv`, patchCsv(), [{ name: 'CSV', extensions: ['csv'] }]);
  if (r) toast('Patchlijst geëxporteerd');
}
