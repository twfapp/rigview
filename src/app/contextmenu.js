// RigView – Rechtsklikmenu.
import { ctx } from './context.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../core/store.js';
import { isMoving } from '../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../ui/dom.js';
import { actions } from './actions.js';
import { fillTruss, reparent } from './actions/rig.js';
import { aimSelected } from './actions/aim.js';
import { autoPatchDialog } from './actions/patch.js';

export function showContext(x, y) {
  const sel = selectedObjs();
  if (!sel.length) return;
  const one = sel.length === 1 ? sel[0] : null;
  const items = [
    { label: 'Inzoomen', key: 'F', onClick: () => ctx.viewport.frameObjects(state.selection) },
    { label: 'Dupliceren', key: '⌘D', onClick: actions.duplicate },
    '-',
  ];
  if (one && (one.type === 'truss' || one.type === 'pipe')) items.push({ label: 'Vul met fixtures…', onClick: () => fillTruss(one.id) });
  if (sel.some((o) => o.type === 'fixture')) {
    items.push({ label: 'Richten op klik', onClick: aimSelected });
    items.push({ label: 'Patchen…', onClick: autoPatchDialog });
  }
  if (sel.some((o) => o.parent)) items.push({ label: 'Loskoppelen van truss', onClick: () => reparent(sel.filter((o) => o.parent).map((o) => o.id), null) });
  items.push({ label: sel.every((o) => o.hidden) ? 'Tonen' : 'Verbergen', onClick: () => updateMany(state.selection, (o) => ({ hidden: !sel.every((s) => s.hidden) }), { label: 'Zichtbaarheid' }) });
  items.push({ label: 'Vergrendelen', onClick: () => { updateMany(state.selection, { locked: true }, { label: 'Vergrendeld' }); select([]); } });
  items.push('-', { label: 'Verwijderen', key: '⌫', onClick: actions.remove });
  contextMenu(x, y, items);
}

export function initContextMenu() {
ctx.viewport.renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (e.__moved) return;
});
// rechtermuis = schuiven; contextmenu alleen bij klikken zonder slepen
{
  let rd = null;
  ctx.viewport.renderer.domElement.addEventListener('pointerdown', (e) => { if (e.button === 2) rd = { x: e.clientX, y: e.clientY }; });
  ctx.viewport.renderer.domElement.addEventListener('pointerup', (e) => {
    if (e.button !== 2 || !rd) return;
    const moved = Math.hypot(e.clientX - rd.x, e.clientY - rd.y) > 4;
    rd = null;
    if (moved) return;
    const id = ctx.viewport._pick(e);
    if (id && !state.selection.includes(id)) select(id);
    if (id || state.selection.length) showContext(e.clientX, e.clientY);
  });
}
}
