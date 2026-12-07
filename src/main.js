import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children, newId,
} from './core/store.js';
import { ingestFrames, setStatus } from './core/dmx.js';
import { isMoving } from './core/library.js';
import { theaterDoc, blankDoc } from './core/templates.js';
import { Viewport } from './three/viewport.js';
import { initTopbar } from './ui/topbar.js';
import { initLeft } from './ui/left.js';
import { initRight } from './ui/right.js';
import { initBottom } from './ui/bottom.js';
import { openFixtureEditor } from './ui/fixtureEditor.js';
import { h, icon, modal, numInput, toast, contextMenu } from './ui/dom.js';
import { saveDoc, openDoc, loadText, exportText, exportPng, patchCsv, isElectron, serialize } from './io/files.js';

const DEG = Math.PI / 180;
if (navigator.platform.toLowerCase().includes('mac')) document.body.classList.add('mac');
if (!isElectron) document.body.classList.remove('mac');

// ---------- start-document ----------
let restored = false;
try {
  const auto = localStorage.getItem('rigview:autosave');
  if (auto) { const d = JSON.parse(auto); loadDoc(d, localStorage.getItem('rigview:autosave-path') || null); restored = true; }
} catch (e) { /* negeren */ }
if (!restored) loadDoc(theaterDoc());

const viewport = new Viewport(document.getElementById('viewport'));
window.__rv = { viewport, state };
viewport.syncAll();
viewport.onSettings(state.doc.settings);

// ---------- acties ----------
const actions = {
  setTool(t) { viewport.setTool(t); emit('tool', t); },
  touch() { commit('Ontwerp'); },
  newDoc,
  open: async () => { if (await confirmDiscard()) openDoc(); },
  save: () => saveDoc(),
  showBottom: (t) => emit('show-bottom', t),
  frame: (ids) => viewport.frameObjects(ids),
  worldPosition: (id) => viewport.worldPosition(id),
  fixtureEditor: () => openFixtureEditor(),
  addItem, reparent, fillTruss, renumber, aimSelected, distribute, alignAxis,
  duplicate: () => { if (state.selection.length) duplicateObjects(state.selection, state.selection.some((id) => getObj(id)?.parent) ? [0.5, 0, 0] : [0.5, 0, 0.5]); },
  remove: () => { if (state.selection.length) removeObjects(state.selection); },
  autoPatchDialog, exportPatch,
  contextMenu: (x, y) => showContext(x, y),
};

initTopbar(document.getElementById('topbar'), actions);
initLeft(document.getElementById('left'), actions);
initRight(document.getElementById('right'), actions);
initBottom(document.getElementById('bottom'), actions);
initViewbar();
viewport.setTool('move');

if (restored) toast('Laatste sessie hersteld');

// ---------- toevoegen ----------
function freeSlotOnRig(rigId) {
  const rig = getObj(rigId);
  const L = rig.length || 6;
  const xs = children(rigId).map((c) => c.position[0]).sort((a, b) => a - b);
  if (!xs.length) return 0;
  for (let x = -L / 2 + 0.4; x <= L / 2 - 0.4; x += 0.5) if (xs.every((v) => Math.abs(v - x) > 0.45)) return +x.toFixed(2);
  return 0;
}

function lastUniverse() {
  const us = fixtures().map((f) => f.universe).filter(Boolean);
  return us.length ? Math.max(...us) : 1;
}

function autoAddress(typeId) {
  const n = getType(typeId).channels.length;
  let u = lastUniverse();
  let a = findFreeAddress(u, n, 1);
  while (a == null && u < 64) { u++; a = findFreeAddress(u, n, 1); }
  return { universe: u, address: a };
}

function defaultFocus(worldPos, hang = true) {
  if (!hang) return [+worldPos.x.toFixed(2), +(worldPos.y + 3).toFixed(2), +(worldPos.z - 3).toFixed(2)];
  return [+worldPos.x.toFixed(2), 1.0, +(worldPos.z > -2 ? worldPos.z - 4 : worldPos.z).toFixed(2)];
}

function addItem(item, placement) {
  if (item.kind === 'fixture') {
    const type = getType(item.typeId);
    let parent = null, position = [0, 0, 0], hang = false;
    if (placement?.rigId) { parent = placement.rigId; position = placement.local.toArray().map((v) => +v.toFixed(3)); hang = true; }
    else if (placement?.point) { position = placement.point.toArray().map((v) => +v.toFixed(3)); }
    else {
      const selRig = selectedObjs().find((o) => o.type === 'truss' || o.type === 'pipe') || (selectedObjs()[0]?.parent && getObj(selectedObjs()[0].parent));
      if (selRig && (selRig.type === 'truss' || selRig.type === 'pipe')) {
        parent = selRig.id; hang = true;
        const v = viewport.views.get(selRig.id);
        position = [freeSlotOnRig(selRig.id), v?.root.userData.hangY ?? -0.15, 0];
      }
    }
    const o = addObject({ type: 'fixture', typeId: type.id, name: '', fid: nextFid(), parent, position, hang, ...autoAddress(type.id) }, { record: false });
    if (!isMoving(type)) {
      const wp = viewport.worldPosition(o.id);
      if (wp) o.focus = defaultFocus(wp, hang);
    }
    emit('object', { id: o.id, patch: { focus: o.focus } });
    commit(`${type.name} toegevoegd`);
    return o;
  }
  const d = catalogDefaults(item.type, item.style);
  let position = [0, 0, 0];
  if (placement?.point) position = placement.point.toArray().map((v) => +v.toFixed(3));
  if (item.type === 'truss' || item.type === 'pipe') position[1] = Math.max(position[1], 6);
  const names = { truss: 'Truss', pipe: 'Trekstang', stage: 'Toneel', box: 'Blok', wall: 'Wand', screen: 'LED-scherm', person: 'Persoon', floor: 'Vloer' };
  const count = state.doc.objects.filter((o) => o.type === item.type).length + 1;
  return addObject({ type: item.type, name: `${names[item.type] || item.type} ${count}`, position, ...d });
}

// ---------- slepen naar viewport ----------
const center = document.getElementById('center');
center.addEventListener('dragover', (e) => {
  if (![...e.dataTransfer.types].includes('application/x-rigview')) return;
  e.preventDefault();
  center.classList.add('drop-hover');
});
center.addEventListener('dragleave', () => center.classList.remove('drop-hover'));
center.addEventListener('drop', (e) => {
  center.classList.remove('drop-hover');
  const raw = e.dataTransfer.getData('application/x-rigview');
  if (!raw) return;
  e.preventDefault();
  const item = JSON.parse(raw);
  const pl = viewport.placementAt(e.clientX, e.clientY);
  if (item.kind !== 'fixture' && pl) pl.rigId = null;
  addItem(item, pl);
});

// ---------- hangen / loskoppelen ----------
function reparent(ids, parentId) {
  for (const id of ids) {
    const o = getObj(id);
    const v = viewport.views.get(id);
    if (!o || !v || id === parentId) continue;
    v.root.updateMatrixWorld(true);
    const wp = v.root.getWorldPosition(new THREE.Vector3());
    const wq = v.root.getWorldQuaternion(new THREE.Quaternion());
    if (parentId) {
      const pv = viewport.views.get(parentId);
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

// ---------- truss vullen ----------
function fillTruss(rigId) {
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
      const v = viewport.views.get(rigId);
      const span = L - margin * 2;
      const list = [];
      for (let i = 0; i < count; i++) {
        const x = count === 1 ? 0 : -span / 2 + (span * i) / (count - 1);
        list.push({ type: 'fixture', typeId, name: '', fid: fid + i, parent: rigId, hang: true, position: [+x.toFixed(3), v?.root.userData.hangY ?? -0.15, 0] });
      }
      const made = addObjects(list, { record: false });
      // richtpunt voor conventionele fixtures
      if (!isMoving(getType(typeId))) made.forEach((o) => { const wp = viewport.worldPosition(o.id); if (wp) o.focus = defaultFocus(wp); emit('object', { id: o.id, patch: { focus: o.focus } }); });
      if (patch) autoPatch(made.map((m) => m.id), uni, addr);
      else commit(`${count} fixtures toegevoegd`);
      select(made.map((m) => m.id));
      toast(`${count} fixtures op ${rig.name || 'truss'}`);
    } }],
  });
}

// ---------- nummeren ----------
function renumber(ids, start) {
  const list = ids.map((id) => ({ id, p: viewport.worldPosition(id) })).filter((x) => x.p);
  list.sort((a, b) => (Math.round(b.p.z * 2) - Math.round(a.p.z * 2)) || (a.p.x - b.p.x));
  updateMany(list.map((l) => l.id), (o, i) => ({ fid: start + i }), { label: 'Hernummerd' });
  toast(`Genummerd ${start} t/m ${start + list.length - 1}`);
}

// ---------- richten ----------
function aimSelected() {
  const fx = selectedObjs().filter((o) => o.type === 'fixture');
  if (!fx.length) return toast('Selecteer eerst één of meer fixtures');
  const banner = h('div', { class: 'aim-banner' }, `Klik op het toneel om ${fx.length > 1 ? `${fx.length} fixtures` : 'de fixture'} te richten · Esc = annuleren`);
  center.append(banner);
  const off = on('aim', (v) => { if (!v) { banner.remove(); off(); } });
  viewport.startAim((p) => {
    const pt = p.toArray().map((x) => +x.toFixed(3));
    fx.forEach((f) => {
      const t = getType(f.typeId);
      if (isMoving(t)) {
        const a = viewport.aimAngles(f.id, pt);
        f.preview = { ...(f.preview || {}), pan: +(((a.pan + 540) % 360) - 180).toFixed(1), tilt: +a.tilt.toFixed(1), intensity: f.preview?.intensity ?? 1 };
        // tilt buiten bereik? draai pan 180 en tilt negatief
        if (Math.abs(f.preview.tilt) > (t.tilt || 270) / 2) { f.preview.tilt = -f.preview.tilt; f.preview.pan = f.preview.pan > 0 ? f.preview.pan - 180 : f.preview.pan + 180; }
        emit('object', { id: f.id, patch: { preview: f.preview } });
      } else {
        f.focus = pt;
        emit('object', { id: f.id, patch: { focus: pt } });
      }
    });
    commit('Gericht');
  });
}

// ---------- uitlijnen ----------
function distribute(axis) {
  const sel = selectedObjs();
  if (sel.length < 3) return toast('Selecteer minstens 3 objecten');
  const sorted = sel.slice().sort((a, b) => a.position[axis] - b.position[axis]);
  const a = sorted[0].position[axis], b = sorted[sorted.length - 1].position[axis];
  const map = new Map(sorted.map((o, i) => [o.id, a + ((b - a) * i) / (sorted.length - 1)]));
  updateMany(sorted.map((o) => o.id), (o) => { const p = [...o.position]; p[axis] = +map.get(o.id).toFixed(3); return { position: p }; }, { label: 'Verdeeld' });
}
function alignAxis(axis) {
  const sel = selectedObjs();
  if (sel.length < 2) return;
  const v = sel[0].position[axis];
  updateMany(sel.map((o) => o.id), (o) => { const p = [...o.position]; p[axis] = v; return { position: p }; }, { label: 'Uitgelijnd' });
}

// ---------- patch ----------
function autoPatchDialog() {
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

async function exportPatch() {
  const r = await exportText(`${state.doc.name || 'Ontwerp'} - patch.csv`, patchCsv(), [{ name: 'CSV', extensions: ['csv'] }]);
  if (r) toast('Patchlijst geëxporteerd');
}

// ---------- nieuw ----------
async function confirmDiscard() {
  if (!state.dirty) return true;
  return new Promise((res) => {
    modal({ title: 'Niet-opgeslagen wijzigingen', body: h('p', {}, `Wil je de wijzigingen in “${state.doc.name}” eerst opslaan?`),
      actions: [
        { label: 'Annuleren', onClick: () => res(false) },
        { label: 'Niet opslaan', danger: true, onClick: () => res(true) },
        { label: 'Opslaan', primary: true, onClick: () => { saveDoc().then((ok) => res(ok)); } },
      ] });
  });
}

async function newDoc() {
  if (!(await confirmDiscard())) return;
  const card = (title, sub, fn) => h('button', { class: 'btn', style: { height: 'auto', padding: '14px', flexDirection: 'column', alignItems: 'flex-start', width: '100%' }, onclick: () => { fn(); m.close(); } },
    h('b', {}, title), h('span', { class: 'hint' }, sub));
  const m = modal({ title: 'Nieuw ontwerp', body: h('div', { style: { display: 'grid', gap: '8px' } },
    card('Leeg', 'Alleen een zaalvloer. Bouw je eigen toneel en rig op.', () => { loadDoc(blankDoc()); afterLoad(); }),
    card('Theater (demo)', 'Toneel, cyclorama, FOH-brug en drie trekken met fixtures.', () => { loadDoc(theaterDoc()); afterLoad(); })) });
}

function afterLoad() {
  localStorage.removeItem('rigview:autosave-path');
  viewport.onSettings(state.doc.settings);
  setTimeout(() => viewport.frameObjects(), 50);
}

// ---------- contextmenu ----------
function showContext(x, y) {
  const sel = selectedObjs();
  if (!sel.length) return;
  const one = sel.length === 1 ? sel[0] : null;
  const items = [
    { label: 'Inzoomen', key: 'F', onClick: () => viewport.frameObjects(state.selection) },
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
viewport.renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (e.__moved) return;
});
// rechtermuis = schuiven; contextmenu alleen bij klikken zonder slepen
{
  let rd = null;
  viewport.renderer.domElement.addEventListener('pointerdown', (e) => { if (e.button === 2) rd = { x: e.clientX, y: e.clientY }; });
  viewport.renderer.domElement.addEventListener('pointerup', (e) => {
    if (e.button !== 2 || !rd) return;
    const moved = Math.hypot(e.clientX - rd.x, e.clientY - rd.y) > 4;
    rd = null;
    if (moved) return;
    const id = viewport._pick(e);
    if (id && !state.selection.includes(id)) select(id);
    if (id || state.selection.length) showContext(e.clientX, e.clientY);
  });
}

// ---------- weergavebalk ----------
function initViewbar() {
  const bar = document.getElementById('viewbar');
  const mk = (mode, label, key) => h('button', { class: 'tb', title: `${label} (${key})`, onclick: () => viewport.setView(mode), 'data-mode': mode }, label);
  const seg = h('div', { class: 'seg' }, mk('persp', '3D', '1'), mk('top', 'Boven', '2'), mk('front', 'Voor', '3'), mk('side', 'Zij', '4'));
  const shot = h('button', { class: 'tb', title: 'Screenshot opslaan', onclick: screenshot }, icon('camera'));
  const frame = h('button', { class: 'tb', title: 'Alles in beeld (F)', onclick: () => viewport.frameObjects(state.selection.length ? state.selection : null) }, icon('focus'));
  bar.append(seg, h('div', { class: 'seg' }, frame, shot));
  const upd = (m) => seg.querySelectorAll('.tb').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  on('view', upd); upd('persp');
  const hud = document.getElementById('hud');
  on('fps', (f) => { hud.textContent = `${f} fps · ${fixtures().length} fixtures`; });
}

async function screenshot() {
  const url = viewport.screenshot();
  const ok = await exportPng(`${state.doc.name || 'RigView'}.png`, url);
  if (ok) toast('Screenshot opgeslagen');
}

// ---------- toetsenbord ----------
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (document.querySelector('.modal-bg')) return;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 's') { e.preventDefault(); saveDoc({ saveAs: e.shiftKey }); return; }
  if (mod && k === 'o') { e.preventDefault(); actions.open(); return; }
  if (mod && k === 'n') { e.preventDefault(); newDoc(); return; }
  if (mod && k === 'd') { e.preventDefault(); actions.duplicate(); return; }
  if (mod && k === 'a') { e.preventDefault(); select(fixtures().filter((f) => !f.locked).map((f) => f.id)); return; }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); actions.remove(); return; }
  if (k === 'escape') { if (viewport.aimMode) viewport.endAim(); else select([]); return; }
  if (k === 'w') actions.setTool('move');
  if (k === 'e') actions.setTool('rotate');
  if (k === 'q') actions.setTool('select');
  if (k === 's') setSetting('snap', !state.doc.settings.snap);
  if (k === 'l') setSetting('labels', !state.doc.settings.labels);
  if (k === 'f') viewport.frameObjects(state.selection.length ? state.selection : null);
  if (k === 'a' && state.selection.length) aimSelected();
  if (k === '1') viewport.setView('persp');
  if (k === '2') viewport.setView('top');
  if (k === '3') viewport.setView('front');
  if (k === '4') viewport.setView('side');
  if (k.startsWith('arrow') && state.selection.length) {
    e.preventDefault();
    const st = e.shiftKey ? 0.5 : 0.05;
    const d = { arrowleft: [-st, 0, 0], arrowright: [st, 0, 0], arrowup: e.altKey ? [0, st, 0] : [0, 0, -st], arrowdown: e.altKey ? [0, -st, 0] : [0, 0, st] }[k];
    updateMany(state.selection, (o) => ({ position: o.position.map((v, i) => +(v + d[i]).toFixed(3)) }), { label: 'Verschoven' });
  }
});

// ---------- Electron koppeling ----------
if (isElectron) {
  const api = window.rigview;
  api.onFrames((frames) => ingestFrames(frames));
  api.onStatus((s) => setStatus(s));
  const s = state.doc.settings;
  api.configureDmx({ artnet: s.artnetEnabled, sacn: s.sacnEnabled, iface: s.iface, sacnUniverses: [...new Set(fixtures().map((f) => f.universe).filter(Boolean))] });
  api.onMenu((c) => {
    const m = {
      new: newDoc, open: actions.open, save: () => saveDoc(), saveAs: () => saveDoc({ saveAs: true }), exportPatch, screenshot,
      undo, redo, duplicate: actions.duplicate, selectAll: () => select(fixtures().map((f) => f.id)),
      'view:persp': () => viewport.setView('persp'), 'view:top': () => viewport.setView('top'), 'view:front': () => viewport.setView('front'), 'view:side': () => viewport.setView('side'),
      help: showHelp,
    }[c];
    m && m();
  });
  api.onRequestClose(async () => { if (await confirmDiscard()) api.confirmClose(); });
  const title = () => api.setTitle(`${state.doc.name}${state.dirty ? ' •' : ''} — RigView`);
  on('dirty', title); on('file', (p) => { title(); if (p) localStorage.setItem('rigview:autosave-path', p); }); title();
}

// ---------- automatisch bewaren (herstel na crash/afsluiten) ----------
let autoT;
on('changed', () => { clearTimeout(autoT); autoT = setTimeout(() => { try { localStorage.setItem('rigview:autosave', serialize()); } catch (e) {} }, 1200); });
on('settings', () => { clearTimeout(autoT); autoT = setTimeout(() => { try { localStorage.setItem('rigview:autosave', serialize()); } catch (e) {} }, 1200); });
on('doc', ({ reason }) => { if (reason === 'load') { viewport.onSettings(state.doc.settings); if (isElectron) window.rigview.setSacnUniverses([...new Set(fixtures().map((f) => f.universe).filter(Boolean))]); } });

function showHelp() {
  modal({ title: 'RigView – snel op weg', body: h('div', { class: 'hint', style: { fontSize: '13px', lineHeight: 1.6 } },
    h('p', {}, h('b', {}, '1. Bouwen. '), 'Sleep een toneel, truss of trekstang uit de bibliotheek naar de 3D-weergave. Versleep met de pijlen (W) of draai (E). Maten pas je rechts aan.'),
    h('p', {}, h('b', {}, '2. Fixtures. '), 'Sleep fixtures op een truss: ze hangen er meteen aan en krijgen automatisch een nummer en adres. Of selecteer een truss en kies “Vul met fixtures”.'),
    h('p', {}, h('b', {}, '3. Richten. '), 'Conventionele lampen richt je met “Klik om te richten” (of toets A). Moving heads volgen de console of de Programmer.'),
    h('p', {}, h('b', {}, '4. Live. '), 'Stuur Art-Net vanaf de Hog naar je Mac. Patch dezelfde universe/adressen; de pil rechtsboven wordt groen.'),
    h('p', {}, h('b', {}, '5. Bewaren. '), '⌘S slaat op als .rigview-bestand. Je laatste sessie wordt ook automatisch bewaard.')),
    actions: [{ label: 'Sluiten', primary: true }] });
}

// eerste keer: in beeld brengen
setTimeout(() => viewport.frameObjects(), 60);
