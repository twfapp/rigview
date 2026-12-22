// RigView – Rechtsklikmenu's: in de 3D-weergave (op een object én op lege plek).
// Werkt met rechtermuisknop, twee-vinger-klik op de trackpad en Ctrl+klik (Mac).
// Rechtermuis slepen blijft schuiven: het menu komt alleen bij klikken zonder slepen.
import { ctx } from './context.js';
import {
  state, on, getObj, getType, select, selectedObjs, updateMany, fixtures, setSetting, emit,
} from '../core/store.js';
import { OBJECT_CATALOG } from '../core/library.js';
import { contextMenu, toast } from '../ui/dom.js';
import { actions } from './actions.js';
import { fillTruss, reparent } from './actions/rig.js';
import { aimSelected } from './actions/aim.js';
import { autoPatchDialog } from './actions/patch.js';
import { distribute, alignAxis } from './actions/align.js';
import { copySel, cutSel, paste, hasClip } from './clipboard.js';
import { realModelStatus, fetchRealModel, fetchAllRealModels } from './actions/realModels.js';

const IS_MAC = /mac/i.test(navigator.platform || navigator.userAgent);
const K = (mac, other) => (IS_MAC ? mac : other);

function viewItems() {
  const vp = ctx.viewport;
  const s = state.doc.settings;
  return [
    { label: 'Aanzicht', items: [
      { label: '3D', key: '1', onClick: () => vp.setView('persp') },
      { label: 'Boven', key: '2', onClick: () => vp.setView('top') },
      { label: 'Voor', key: '3', onClick: () => vp.setView('front') },
      { label: 'Zij', key: '4', onClick: () => vp.setView('side') },
      '-',
      { label: 'Alles in beeld', key: 'F', onClick: () => vp.frameObjects() },
    ] },
    { label: 'Weergave', items: [
      { label: 'Stage (licht & haze)', checked: s.viewMode !== 'build', onClick: () => setSetting('viewMode', 'stage') },
      { label: 'Bouwen (droog, maten)', checked: s.viewMode === 'build', onClick: () => setSetting('viewMode', 'build') },
      '-',
      { label: 'Fixturenummers', key: 'L', checked: !!s.labels, onClick: () => setSetting('labels', !s.labels) },
      { label: 'Vloerraster', checked: s.floorGrid !== false, onClick: () => setSetting('floorGrid', s.floorGrid === false) },
      { label: 'Uitlijnen op raster', key: 'S', checked: !!s.snap, onClick: () => setSetting('snap', !s.snap) },
    ] },
  ];
}

// Menu op een lege plek: toevoegen, plakken, selecteren, aanzicht
function emptyMenu(x, y, point) {
  const at = point ? { point } : null;
  const entries = (list) => list.map((o) => ({
    label: o.name, onClick: () => actions.addItem({ kind: 'object', type: o.type, style: o.defaults.style }, at),
  }));
  const add = entries(OBJECT_CATALOG.filter((o) => o.type !== 'floor' && o.type !== 'prop'));
  contextMenu(x, y, [
    { label: 'Plakken', key: K('⌘V', 'Ctrl+V'), disabled: !hasClip(), onClick: () => paste(point ? point.toArray() : null) },
    '-',
    { label: 'Toevoegen', items: [
      { label: 'Fixture uit bibliotheek…', onClick: () => actions.showPanel('lib') },
      { label: 'Lampen op een truss hangen…', onClick: () => import('./actions/hangMany.js').then((m) => m.hangDialog({})) },
      { label: 'Fixture zoeken (GDTF/OFL)…', onClick: () => actions.fixtureBrowser() },
      '-', ...add,
    ] },
    { label: 'Instrument of podiumspullen', items: entries(OBJECT_CATALOG.filter((o) => o.type === 'prop')) },
    { label: 'Alle fixtures selecteren', key: K('⌘A', 'Ctrl+A'), onClick: () => select(fixtures().filter((f) => !f.locked).map((f) => f.id)) },
    { label: 'Alles ontgrendelen', disabled: !state.doc.objects.some((o) => o.locked), onClick: () => updateMany(state.doc.objects.filter((o) => o.locked).map((o) => o.id), { locked: false }, { label: 'Ontgrendeld' }) },
    { label: 'Alles tonen', disabled: !state.doc.objects.some((o) => o.hidden), onClick: () => updateMany(state.doc.objects.filter((o) => o.hidden).map((o) => o.id), { hidden: false }, { label: 'Getoond' }) },
    '-',
    ...viewItems(),
    { label: 'Meten', key: 'M', onClick: () => ctx.viewport.startMeasure() },
    { label: 'Echte 3D-modellen ophalen (alle lampen)', onClick: fetchAllRealModels },
    { label: 'Screenshot…', onClick: () => import('./viewbar.js').then((m) => m.screenshot()) },
    '-',
    { label: 'Instellingen…', key: K('⌘,', 'Ctrl+,'), onClick: () => actions.settings() },
  ]);
}

// Menu op de selectie (object(en) in 3D, scèneboom, patchlijst)
export function showContext(x, y, { point = null } = {}) {
  const sel = selectedObjs();
  if (!sel.length) return emptyMenu(x, y, point);
  const one = sel.length === 1 ? sel[0] : null;
  const fx = sel.filter((o) => o.type === 'fixture');
  const rigs = sel.filter((o) => o.type === 'truss' || o.type === 'pipe');
  const allHidden = sel.every((o) => o.hidden);
  const title = one ? (one.type === 'fixture' ? `${one.fid ?? ''} · ${one.name || getType(one.typeId).name}` : (one.name || one.type)) : `${sel.length} geselecteerd`;
  const items = [
    { label: 'Knippen', key: K('⌘X', 'Ctrl+X'), onClick: cutSel },
    { label: 'Kopiëren', key: K('⌘C', 'Ctrl+C'), onClick: copySel },
    { label: 'Plakken', key: K('⌘V', 'Ctrl+V'), disabled: !hasClip(), onClick: () => paste(point ? point.toArray() : null) },
    { label: 'Dupliceren', key: K('⌘D', 'Ctrl+D'), onClick: actions.duplicate },
    '-',
    { label: 'Inzoomen', key: 'F', onClick: () => ctx.viewport.frameObjects(state.selection) },
    { label: 'Eigenschappen', key: 'I', onClick: () => actions.showPanel('props') },
  ];
  if (fx.length) {
    items.push('-',
      { label: 'Fixturetype', items: [
        { label: 'Type wijzigen (change type)…', onClick: () => import('./actions/changeType.js').then((m) => m.changeTypeDialog(fx.map((f) => f.id))) },
        { label: 'Type bewerken – kanalen (alle lampen van dit type)…', onClick: () => import('./actions/changeType.js').then((m) => m.editTypeOf(fx.map((f) => f.id), { all: true })) },
        { label: 'Als kopie bewerken (alleen deze selectie)…', onClick: () => import('./actions/changeType.js').then((m) => m.editTypeOf(fx.map((f) => f.id), { all: false })) },
        '-',
        { label: 'Selecteer alle lampen van dit type', onClick: () => import('./actions/changeType.js').then((m) => m.selectSameType(fx[0].id)) },
      ] },
      { label: 'Op truss hangen en verdelen…', onClick: () => import('./actions/hangMany.js').then((m) => m.hangDialog({ ids: fx.map((f) => f.id) })) },
      { label: 'Plekken wisselen', disabled: fx.length !== 2, onClick: () => import('./actions/hangMany.js').then((m) => m.swapFixtures(fx[0].id, fx[1].id)) },
      { label: 'Richten op klik', key: 'A', onClick: aimSelected },
      { label: 'Patchen…', onClick: autoPatchDialog },
      { label: 'Patch wissen', disabled: !fx.some((f) => f.address), onClick: () => updateMany(fx.map((f) => f.id), { address: null }, { label: 'Patch gewist' }) },
      { label: 'Hernummeren vanaf…', onClick: () => actions.renumberDialog?.() },
      { label: 'Zelfde type selecteren', onClick: () => { const ts = new Set(fx.map((f) => f.typeId)); select(fixtures().filter((f) => ts.has(f.typeId)).map((f) => f.id)); } },
    );
    if (one) items.push({ label: 'Fixturetype bewerken…', onClick: () => actions.fixtureEditor(one.typeId) });
    const st = new Set(fx.map((f) => realModelStatus(getType(f.typeId))));
    if (st.has('available') || st.has('login')) items.push({ label: 'Echt 3D-model ophalen (GDTF Share)', onClick: () => { const ids = [...new Set(fx.map((f) => f.typeId))]; ids.forEach((id) => fetchRealModel(id)); } });
  }
  if (one && rigs.length) items.push('-', { label: 'Lampen ophangen (aantal, mooi verdeeld)…', onClick: () => import('./actions/hangMany.js').then((m) => m.hangDialog({ rigId: one.id })) },
    { label: 'Lampen op deze truss gelijk verdelen', onClick: () => import('./actions/hangMany.js').then((m) => m.evenOutRig(one.id)) },
    { label: 'Fixtures op deze truss selecteren', onClick: () => select(state.doc.objects.filter((o) => o.parent === one.id).map((o) => o.id)) });
  if (sel.some((o) => o.parent)) items.push({ label: 'Loskoppelen van truss', onClick: () => reparent(sel.filter((o) => o.parent).map((o) => o.id), null) });
  if (sel.length >= 2) items.push('-', { label: 'Uitlijnen', items: [
    { label: 'Links/rechts gelijk (X)', onClick: () => alignAxis(0) },
    { label: 'Zelfde hoogte (Y)', onClick: () => alignAxis(1) },
    { label: 'Voor/achter gelijk (Z)', onClick: () => alignAxis(2) },
    '-',
    { label: 'Gelijk verdelen over X', disabled: sel.length < 3, onClick: () => distribute(0) },
    { label: 'Gelijk verdelen over Z', disabled: sel.length < 3, onClick: () => distribute(2) },
  ] });
  items.push('-',
    { label: allHidden ? 'Tonen' : 'Verbergen', onClick: () => updateMany(state.selection, { hidden: !allHidden }, { label: 'Zichtbaarheid' }) },
    { label: 'Vergrendelen', onClick: () => { updateMany(state.selection, { locked: true }, { label: 'Vergrendeld' }); select([]); } },
    '-',
    { label: 'Verwijderen', key: '⌫', danger: true, onClick: actions.remove });
  contextMenu(x, y, items, { title });
}

export function initContextMenu() {
  const el = ctx.viewport.renderer.domElement;
  let rd = null; // { x, y, moved, up, pending }
  const open = (cx, cy) => {
    const e = { clientX: cx, clientY: cy };
    const id = ctx.viewport._pick(e);
    if (id && !state.selection.includes(id)) select(id);
    if (!id && state.selection.length) select([]);
    const point = ctx.viewport._surfacePoint(e);
    showContext(cx, cy, { point });
  };
  el.addEventListener('pointerdown', (e) => { if (e.button === 2) rd = { x: e.clientX, y: e.clientY, moved: false, up: false, pending: false }; });
  window.addEventListener('pointermove', (e) => { if (rd && !rd.up && Math.hypot(e.clientX - rd.x, e.clientY - rd.y) > 5) rd.moved = true; });
  window.addEventListener('pointerup', (e) => {
    if (e.button !== 2 || !rd) return;
    rd.up = true;
    if (rd.pending && !rd.moved) open(rd.x, rd.y);
    if (rd.pending || rd.moved) rd = null;
    else setTimeout(() => { rd = null; }, 300);
  });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!rd) { open(e.clientX, e.clientY); return; } // Ctrl+klik op Mac of menutoets
    if (rd.up) { if (!rd.moved) open(rd.x, rd.y); rd = null; return; } // Windows: contextmenu na loslaten
    rd.pending = true; // Mac: contextmenu bij indrukken → wachten tot loslaten (slepen = schuiven)
  });
  on('context-menu', ({ x, y }) => showContext(x, y));
}
