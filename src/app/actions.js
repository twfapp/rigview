// RigView – Centrale lijst met acties die de panelen (links, rechts, onder, bovenbalk) gebruiken.
// Wil je weten wat een knop doet? Zoek hier de actie en volg de import naar het juiste bestand.
import { state, emit, getObj, commit, duplicateObjects, removeObjects } from '../core/store.js';
import { saveDoc, openDoc } from '../io/files.js';
import { openFixtureEditor } from '../ui/fixtureEditor.js';
import { ctx } from './context.js';
import { getPrefs, setPref } from '../core/prefs.js';
import { addItem } from './actions/place.js';
import { reparent, fillTruss } from './actions/rig.js';
import { renumber, autoPatchDialog, exportPatch } from './actions/patch.js';
import { aimSelected } from './actions/aim.js';
import { distribute, alignAxis } from './actions/align.js';
import { newDoc, confirmDiscard } from './document.js';
import { showContext } from './contextmenu.js';
import { pickGdtf } from './actions/importGdtf.js';
import { openFixtureBrowser } from '../ui/fixtureBrowser.js';

export const actions = {
  settings: (page) => import('../ui/settings.js').then((m) => m.openSettings(page)),
  setTool(t) { ctx.viewport.setTool(t); emit('tool', t); },
  touch() { commit('Ontwerp'); },
  newDoc,
  open: async () => { if (await confirmDiscard()) openDoc(); },
  save: () => saveDoc(),
  showBottom: (t) => { if (getPrefs().layout.dock === 'hidden') setPref('layout.dock', 'bottom'); emit('show-bottom', t); },
  frame: (ids) => ctx.viewport.frameObjects(ids),
  worldPosition: (id) => ctx.viewport.worldPosition(id),
  fixtureEditor: (id) => openFixtureEditor(id),
  importGdtf: () => pickGdtf(),
  fixtureBrowser: (tab) => openFixtureBrowser(tab),
  addItem, reparent, fillTruss, renumber, aimSelected, distribute, alignAxis,
  duplicate: () => { if (state.selection.length) duplicateObjects(state.selection, state.selection.some((id) => getObj(id)?.parent) ? [0.5, 0, 0] : [0.5, 0, 0.5]); },
  remove: () => { if (state.selection.length) removeObjects(state.selection); },
  autoPatchDialog, exportPatch,
  contextMenu: (x, y) => showContext(x, y),
};
window.__rvActions = actions; // voor knoppen in het instellingenmenu
