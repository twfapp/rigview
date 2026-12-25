// RigView – Koppeling met de Mac-app (DMX-ontvangst, menu, venster sluiten).
import { copySel, cutSel, paste } from './clipboard.js';
import { ctx } from './context.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../core/store.js';
import { isMoving } from '../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../ui/dom.js';
import { ingestFrames, setStatus } from '../core/dmx.js';
import { saveDoc, isElectron } from '../io/files.js';
import { actions } from './actions.js';
import { newDoc, confirmDiscard } from './document.js';
import { exportPatch } from './actions/patch.js';
import { screenshot } from './viewbar.js';
import { showHelp } from './help.js';
import { openSettings } from '../ui/settings.js';
import { markCleanExit } from './performance.js';

export function initElectron() {
  if (!isElectron) return;
  const api = window.rigview;
{
  api.onFrames((frames) => ingestFrames(frames));
  api.onStatus((s) => setStatus(s));
  const s = state.doc.settings;
  api.configureDmx({ artnet: s.artnetEnabled, sacn: s.sacnEnabled, iface: s.iface, sacnUniverses: [...new Set(fixtures().map((f) => f.universe).filter(Boolean))] });
  api.onMenu((c) => {
    // in een tekstveld gedragen knippen/plakken/ongedaan maken zich gewoon als tekstbewerking
    const a = document.activeElement;
    const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && !['range', 'checkbox', 'color'].includes(a.type);
    const native = { cut: 'cut', copy: 'copy', paste: 'paste', selectAll: 'selectAll', undo: 'undo', redo: 'redo', delete: 'delete' };
    if (typing && native[c]) { document.execCommand(native[c]); return; }
    if (c.startsWith('run:')) { import('./nativeMenu.js').then((m) => m.runNativeMenu(c.slice(4))); return; }
    if (c.startsWith('panel:')) { actions.togglePanel(c.slice(6)); return; }
    if (c.startsWith('preset:')) { import('../ui/layout.js').then((L) => L.applyPreset(c.slice(7))); return; }
    const m = {
      palette: () => import('../ui/palette.js').then((m) => m.openPalette()), account: () => import('../ui/account.js').then((m) => m.openLogin()),
      printPlan: () => import('../io/printPlan.js').then((m) => m.printPlan()),
      printMaten: () => import('../io/printPlan.js').then((m) => m.printPlan({ only: ['maten', 'truss'] })),
      exportMagicQ: actions.exportMagicQ, hogPatch: actions.hogPatch,
      cut: cutSel, copy: copySel, paste: () => paste(), delete: actions.remove, findFixture: () => actions.showPanel('lib'),
      new: newDoc, open: actions.open, start: () => import('../ui/startScreen.js').then((m) => m.showStart({ restored: true })), save: () => saveDoc(), saveAs: () => saveDoc({ saveAs: true }), exportPatch, screenshot,
      undo, redo, duplicate: actions.duplicate, selectAll: () => select(fixtures().map((f) => f.id)),
      selectSameType: () => state.selection[0] && import('./actions/changeType.js').then((m) => m.selectSameType(state.selection[0])),
      changeType: () => import('./actions/changeType.js').then((m) => m.changeTypeDialog()),
      editType: () => import('./actions/changeType.js').then((m) => m.editTypeOf()),
      'view:persp': () => ctx.viewport.setView('persp'), 'view:top': () => ctx.viewport.setView('top'), 'view:front': () => ctx.viewport.setView('front'), 'view:side': () => ctx.viewport.setView('side'),
      help: showHelp, settings: () => openSettings(), toggleMode: () => setSetting('viewMode', state.doc.settings.viewMode === 'build' ? 'stage' : 'build'),
    }[c];
    m && m();
  });
  api.onRequestClose(async () => { if (state.dirty ? await confirmDiscard() : (!api.askQuit || await api.askQuit())) { markCleanExit(); api.confirmClose(); } });
  const title = () => { api.setTitle(`${state.doc.name}${state.dirty ? ' •' : ''} — RigView`); api.docInfo?.({ name: state.doc.name, path: state.filePath || null }); };
  // menu's in de Mac-menubalk; de balk in het venster zelf verdwijnt dan
  import('./nativeMenu.js').then((m) => { if (m.initNativeMenu() && api.platform === 'darwin') document.body.classList.add('native-menu'); });
  on('dirty', title); on('doc', (e) => { if (e?.reason === 'load') title(); }); on('file', (p) => { title(); if (p) localStorage.setItem('rigview:autosave-path', p); }); title();
}

  // Netwerkkabel omgezet (of dat lukt niet): even laten zien
  api.onNetEvent?.((ev) => toast(ev.text[0].toUpperCase() + ev.text.slice(1), ev.kind === 'let' ? 8000 : 4000));

  // Update-melding: Claude heeft een nieuwe versie klaargezet
  let shown = false;
  api.onUpdate((info) => {
    if (shown) return;
    shown = true;
    const bar = h('div', { class: 'update-bar' },
      h('span', {}, `RigView ${info.version} staat klaar.`),
      h('button', { class: 'btn sm primary', onclick: async () => { if (state.dirty) await saveDoc(); markCleanExit(); const ok = await api.installUpdate(); if (!ok) shown = false; } }, 'Nu bijwerken'),
      h('button', { class: 'btn sm', onclick: () => bar.remove() }, 'Later'));
    document.body.append(bar);
  });
}
