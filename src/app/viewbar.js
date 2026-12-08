// RigView – Knoppenbalk in de 3D-weergave (aanzichten, inzoomen, screenshot).
import { ctx } from './context.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../core/store.js';
import { isMoving } from '../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../ui/dom.js';
import { exportPng } from '../io/files.js';

export function initViewbar() {
  const bar = document.getElementById('viewbar');
  const mk = (mode, label, key) => h('button', { class: 'tb', title: `${label} (${key})`, onclick: () => ctx.viewport.setView(mode), 'data-mode': mode }, label);
  const seg = h('div', { class: 'seg' }, mk('persp', '3D', '1'), mk('top', 'Boven', '2'), mk('front', 'Voor', '3'), mk('side', 'Zij', '4'));
  const shot = h('button', { class: 'tb', title: 'Screenshot opslaan', onclick: screenshot }, icon('camera'));
  const frame = h('button', { class: 'tb', title: 'Alles in beeld (F)', onclick: () => ctx.viewport.frameObjects(state.selection.length ? state.selection : null) }, icon('focus'));
  const meas = h('button', { class: 'tb', title: 'Meten: klik twee punten (M) · Esc wist', onclick: () => (ctx.viewport.measure ? ctx.viewport.endMeasure({ keep: false }) : ctx.viewport.startMeasure()) }, icon('ruler'), 'Meten');
  on('measure', (v) => meas.classList.toggle('on', v));
  const vpB = h('button', { class: 'tb', title: 'Kijkposities, kijken vanaf een stoel, zaalfoto', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); import('./viewpoints.js').then((m) => m.viewpointMenu(r.left, r.bottom + 4)); } }, icon('eye'), h('span', { class: 'vp-name' }, 'Kijkpositie'), h('span', { class: 'caret' }, '▾'));
  on('viewpoint', (p) => { vpB.querySelector('.vp-name').textContent = p?.name || 'Kijkpositie'; });
  on('view', (m) => { if (m !== 'persp') vpB.querySelector('.vp-name').textContent = 'Kijkpositie'; });
  bar.append(seg, h('div', { class: 'seg' }, frame, meas, shot), h('div', { class: 'seg' }, vpB));
  const upd = (m) => seg.querySelectorAll('.tb').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  on('view', upd); upd('persp');
  const hud = document.getElementById('hud');
  on('fps', (f) => { hud.textContent = `${f} fps · ${fixtures().length} fixtures`; });
}

export async function screenshot() {
  const url = ctx.viewport.screenshot();
  const ok = await exportPng(`${state.doc.name || 'RigView'}.png`, url);
  if (ok) toast('Screenshot opgeslagen');
}
