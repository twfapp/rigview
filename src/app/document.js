// RigView – Nieuw ontwerp, wijzigingen bewaren, automatisch opslaan.
import { ctx } from './context.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../core/store.js';
import { isMoving } from '../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../ui/dom.js';
import { saveDoc, serialize, isElectron, writeAutosave } from '../io/files.js';
import { theaterDoc, blankDoc, DEMO_SPOT_CATALOG } from '../core/templates.js';

export async function confirmDiscard() {
  if (!state.dirty) return true;
  // in de Mac-app: de echte macOS-vraag
  if (window.rigview?.askSave) {
    const a = await window.rigview.askSave(state.doc.name || 'Naamloos');
    if (a === 'save') return saveDoc();
    return a === 'discard';
  }
  return new Promise((res) => {
    modal({ title: 'Niet-opgeslagen wijzigingen', body: h('p', {}, `Wil je de wijzigingen in “${state.doc.name}” eerst opslaan?`),
      actions: [
        { label: 'Annuleren', onClick: () => res(false) },
        { label: 'Niet opslaan', danger: true, onClick: () => res(true) },
        { label: 'Opslaan', primary: true, onClick: () => { saveDoc().then((ok) => res(ok)); } },
      ] });
  });
}

export async function newDoc() {
  if (!(await confirmDiscard())) return;
  const card = (title, sub, fn) => h('button', { class: 'btn', style: { height: 'auto', padding: '14px', flexDirection: 'column', alignItems: 'flex-start', width: '100%' }, onclick: () => { fn(); m.close(); } },
    h('b', {}, title), h('span', { class: 'hint' }, sub));
  const m = modal({ title: 'Nieuw ontwerp', body: h('div', { style: { display: 'grid', gap: '8px' } },
    card('Leeg', 'Alleen een zaalvloer. Bouw je eigen toneel en rig op.', () => { loadDoc(blankDoc()); afterLoad(); }),
    card('Theater (demo)', 'Toneel, cyclorama, FOH-brug en drie trekken. Met 3× Martin MAC Quantum Profile (Basic) op universe 1, adres 301 / 321 / 341.', async () => { try { const { importCatalog } = await import('./actions/importCatalog.js'); await importCatalog(DEMO_SPOT_CATALOG, { quiet: true }); } catch (e) { /* dan generiek */ } loadDoc(theaterDoc()); afterLoad(); })) });
}

export function afterLoad() {
  localStorage.removeItem('rigview:autosave-path');
  ctx.viewport.onSettings(state.doc.settings);
  setTimeout(() => ctx.viewport.frameObjects(), 50);
}


export function initAutosave() {
let autoT;
on('changed', () => { clearTimeout(autoT); autoT = setTimeout(() => { writeAutosave(); }, 1200); });
on('settings', () => { clearTimeout(autoT); autoT = setTimeout(() => { writeAutosave(); }, 1200); });
on('doc', ({ reason }) => { if (reason === 'load') { ctx.viewport.onSettings(state.doc.settings); if (isElectron) window.rigview.setSacnUniverses([...new Set(fixtures().map((f) => f.universe).filter(Boolean))]); } });

}
