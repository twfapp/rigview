// RigView – Sneltoetsen.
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
import { saveDoc } from '../io/files.js';
import { newDoc } from './document.js';
import { aimSelected } from './actions/aim.js';
import { openSettings } from '../ui/settings.js';
import { getPrefs, setPref } from '../core/prefs.js';
import { copySel, cutSel, paste } from './clipboard.js';

export function initKeyboard() {
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (document.querySelector('.modal-bg')) return;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 's') { e.preventDefault(); saveDoc({ saveAs: e.shiftKey }); return; }
  if (mod && k === 'o') { e.preventDefault(); if (e.shiftKey) import('../ui/startScreen.js').then((m) => m.showStart({ restored: true })); else actions.open(); return; }
  if (mod && k === 'n') { e.preventDefault(); newDoc(); return; }
  if (mod && k === ',') { e.preventDefault(); openSettings(); return; }
  if (mod && k === 'd') { e.preventDefault(); actions.duplicate(); return; }
  if (mod && k === 'c') { e.preventDefault(); copySel(); return; }
  if (mod && k === 'x') { e.preventDefault(); cutSel(); return; }
  if (mod && k === 'v') { e.preventDefault(); paste(); return; }
  if (mod && k === 'f') { e.preventDefault(); actions.showPanel('lib'); return; }
  if (mod && k === 'p') { e.preventDefault(); if (e.shiftKey) import('./viewbar.js').then((m) => m.screenshot()); else import('../io/printPlan.js').then((m) => m.printPlan()); return; }
  if (mod && k === 'k') { e.preventDefault(); import('../ui/palette.js').then((m) => m.openPalette()); return; }
  if (mod && e.shiftKey && k === 'a') { e.preventDefault(); if (state.selection[0]) import('./actions/changeType.js').then((m) => m.selectSameType(state.selection[0])); return; }
  if (mod && k === 'a') { e.preventDefault(); select(fixtures().filter((f) => !f.locked).map((f) => f.id)); return; }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); actions.remove(); return; }
  if (k === 'b') { actions.togglePanel('lib'); return; }
  if (k === 'i') { actions.togglePanel('props'); return; }
  if (k === 'p') { actions.togglePanel('patch'); return; }
  if (k === 'u') { actions.togglePanel('universe'); return; }
  if (k === 'o') { actions.togglePanel('scene'); return; }
  if (k === 'tab') { e.preventDefault(); setSetting('viewMode', state.doc.settings.viewMode === 'build' ? 'stage' : 'build'); return; }
  if (k === 'm') { ctx.viewport.measure ? ctx.viewport.endMeasure({ keep: false }) : ctx.viewport.startMeasure(); return; }
  if (k === 'escape') { if (ctx.viewport.measure || ctx.viewport.measureLine.visible) { ctx.viewport.endMeasure({ keep: false }); return; } if (ctx.viewport.aimMode) ctx.viewport.endAim(); else select([]); return; }
  if (k === 'w') actions.setTool('move');
  if (k === 'e') actions.setTool('rotate');
  if (k === 'q') actions.setTool('select');
  if (k === 's') setSetting('snap', !state.doc.settings.snap);
  if (k === 'l') setSetting('labels', !state.doc.settings.labels);
  if (k === 'f') ctx.viewport.frameObjects(state.selection.length ? state.selection : null);
  if (k === 'a' && state.selection.length) aimSelected();
  if (k === '1') ctx.viewport.setView('persp');
  if (k === '2') ctx.viewport.setView('top');
  if (k === '3') ctx.viewport.setView('front');
  if (k === '4') ctx.viewport.setView('side');
  if (k.startsWith('arrow') && state.selection.length) {
    e.preventDefault();
    const st = e.shiftKey ? 0.5 : 0.05;
    const d = { arrowleft: [-st, 0, 0], arrowright: [st, 0, 0], arrowup: e.altKey ? [0, st, 0] : [0, 0, -st], arrowdown: e.altKey ? [0, -st, 0] : [0, 0, st] }[k];
    updateMany(state.selection, (o) => ({ position: o.position.map((v, i) => +(v + d[i]).toFixed(3)) }), { label: 'Verschoven' });
  }
});
}
