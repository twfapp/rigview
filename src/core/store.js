// Centrale ontwerpstatus: objecten, selectie, instellingen, ongedaan maken.
import { BUILTIN_TYPES, OBJECT_CATALOG, autoCells } from './library.js';
import { loadLibrary } from './userLibrary.js';

const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, payload) {
  (listeners.get(evt) || []).forEach((fn) => fn(payload));
}

let _id = Date.now() % 100000;
export const newId = (p = 'o') => `${p}${(++_id).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const DEFAULT_SETTINGS = {
  haze: 0.45,
  ambient: 0.06,
  bloom: 0.8,
  quality: 'high',        // low | medium | high
  shadows: true,
  labels: true,
  designLight: true,      // ontwerplicht: fixtures zonder DMX tonen previewwaarden
  artnetZeroBased: true,  // Art-Net universe 0 = universe 1 in RigView
  sacnEnabled: false,
  artnetEnabled: true,
  iface: '0.0.0.0',      // 0.0.0.0 = automatisch de juiste netwerkkaart
  motorFlow: true,       // moving heads draaien met motorsnelheid (uit = springen)
  motorSpeed: 1,         // 1 = echt, lager = trager
  snap: true,
  snapMove: 0.05,
  snapRotate: 15,
  floorGrid: true,
  viewMode: 'stage',     // stage | build
  dimensions: true,      // maten tonen in bouwstand
  focusLines: true,      // richtlijnen in bouwstand
  buildBrightness: 1,    // helderheid in bouwstand (0,3–3)
  buildBg: 'grey',       // achtergrond bouwstand: dark | grey | light
};

export const state = {
  doc: null,
  filePath: null,
  dirty: false,
  selection: [],     // ids
  tool: 'move',      // select | move | rotate
  types: new Map(),  // id -> type
};

export function emptyDoc() {
  return { app: 'RigView', version: 1, name: 'Nieuw ontwerp', settings: { ...DEFAULT_SETTINGS }, objects: [], customTypes: [] };
}

// Volgorde: generiek → Mijn bibliotheek (deze Mac) → eigen types in dit ontwerp (gaan voor)
export function rebuildTypes() {
  state.types.clear();
  const lib = loadLibrary();
  const libIds = new Set(lib.map((t) => t.id));
  // cel-balken (meerdere keren hetzelfde kleurkanaal) krijgen vanzelf losse cellen (library.autoCells)
  const put = (t, extra) => state.types.set(t.id, { ...t, ...autoCells(t), ...extra });
  BUILTIN_TYPES.forEach((t) => put(t, { builtin: true }));
  lib.forEach((t) => put(t, { builtin: false, library: true }));
  (state.doc.customTypes || []).forEach((t) => {
    if (t.embedded && libIds.has(t.id)) return; // meegeleverde kopie; jouw bibliotheek is leidend
    put(t, { builtin: false, library: false });
  });
}

// Zorgt dat elk gebruikt bibliotheektype als kopie in het ontwerpbestand staat (embedded),
// zodat het bestand ook op een andere Mac (zonder jouw bibliotheek) werkt.
export function embedUsedTypes() {
  const own = (state.doc.customTypes || []).filter((t) => !t.embedded);
  const ownIds = new Set(own.map((t) => t.id));
  const used = new Set(fixtures().map((f) => f.typeId));
  const embedded = [];
  for (const id of used) {
    const t = state.types.get(id);
    if (!t || t.builtin || ownIds.has(id)) continue;
    const { builtin, library, ...clean } = t;
    embedded.push({ ...clean, embedded: true });
  }
  state.doc.customTypes = [...own, ...embedded];
}

export function getType(id) {
  return state.types.get(id) || state.types.get('gen-dimmer-par64');
}

export function getObj(id) { return state.doc.objects.find((o) => o.id === id); }
export function children(id) { return state.doc.objects.filter((o) => o.parent === id); }
export function fixtures() { return state.doc.objects.filter((o) => o.type === 'fixture'); }

// ---------- Ongedaan maken (snapshots) ----------
const undoStack = [];
const redoStack = [];
let lastSnap = null;

function snap() { return JSON.stringify({ objects: state.doc.objects, customTypes: state.doc.customTypes, settings: state.doc.settings, notes: state.doc.notes || [] }); }

export function resetHistory() {
  undoStack.length = 0; redoStack.length = 0; lastSnap = snap();
}

// Roep commit() aan NA een wijziging; dan komt de vorige toestand op de stapel.
export function commit(label = 'Wijziging', { structural = true } = {}) {
  const now = snap();
  if (now === lastSnap) return;
  undoStack.push(lastSnap);
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  lastSnap = now;
  setDirty(true);
  emit('changed', { label, structural });
}

function restore(s) {
  const d = JSON.parse(s);
  state.doc.objects = d.objects;
  state.doc.customTypes = d.customTypes;
  state.doc.settings = { ...DEFAULT_SETTINGS, ...d.settings };
  state.doc.notes = d.notes || [];
  rebuildTypes();
  state.selection = state.selection.filter((id) => getObj(id));
  lastSnap = s;
  setDirty(true);
  emit('doc', { reason: 'undo' });
  emit('selection', state.selection);
}

export function undo() { if (!undoStack.length) return; redoStack.push(snap()); restore(undoStack.pop()); }
export function redo() { if (!redoStack.length) return; undoStack.push(snap()); restore(redoStack.pop()); }
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

export function setDirty(v) {
  state.dirty = v;
  emit('dirty', v);
}

// ---------- Document laden ----------
export function loadDoc(doc, filePath = null) {
  const d = { ...emptyDoc(), ...doc };
  d.settings = { ...DEFAULT_SETTINGS, ...(doc.settings || {}) };
  d.objects = (doc.objects || []).map((o) => ({ rotation: [0, 0, 0], position: [0, 0, 0], ...o }));
  state.doc = d;
  state.filePath = filePath;
  state.selection = [];
  rebuildTypes();
  resetHistory();
  setDirty(false);
  emit('doc', { reason: 'load' });
  emit('selection', state.selection);
  emit('settings', d.settings);
}

// ---------- Selectie ----------
export function select(ids, { add = false, toggle = false } = {}) {
  ids = Array.isArray(ids) ? ids : [ids];
  if (toggle) {
    const set = new Set(state.selection);
    ids.forEach((id) => (set.has(id) ? set.delete(id) : set.add(id)));
    state.selection = [...set];
  } else if (add) {
    state.selection = [...new Set([...state.selection, ...ids])];
  } else {
    state.selection = ids.filter(Boolean);
  }
  emit('selection', state.selection);
}
export const selectedObjs = () => state.selection.map(getObj).filter(Boolean);

// ---------- Instellingen ----------
export function setSetting(key, value, { record = false } = {}) {
  state.doc.settings[key] = value;
  emit('settings', state.doc.settings);
  if (record) commit('Instelling');
  else setDirty(true);
}

// ---------- Objecten ----------
export function nextFid() {
  const ids = fixtures().map((f) => f.fid || 0);
  return (ids.length ? Math.max(...ids) : 100) + 1;
}

export function catalogDefaults(type, style) {
  const c = OBJECT_CATALOG.find((o) => o.type === type && (!style || o.defaults.style === style)) || OBJECT_CATALOG.find((o) => o.type === type);
  return c ? { ...c.defaults } : {};
}

export function addObject(o, { selectIt = true, record = true } = {}) {
  const obj = { id: newId(o.type === 'fixture' ? 'f' : 'o'), position: [0, 0, 0], rotation: [0, 0, 0], ...o };
  state.doc.objects.push(obj);
  emit('doc', { reason: 'add', ids: [obj.id] });
  if (selectIt) select(obj.id);
  if (record) commit(`${obj.name || obj.type} toegevoegd`);
  return obj;
}

export function addObjects(list, { record = true } = {}) {
  const made = list.map((o) => {
    const obj = { id: o.id || newId(o.type === 'fixture' ? 'f' : 'o'), position: [0, 0, 0], rotation: [0, 0, 0], ...o };
    state.doc.objects.push(obj);
    return obj;
  });
  emit('doc', { reason: 'add', ids: made.map((m) => m.id) });
  if (record) commit(`${made.length} objecten toegevoegd`);
  return made;
}

export function updateObject(id, patch, { record = true, label = 'Gewijzigd' } = {}) {
  const o = getObj(id);
  if (!o) return;
  Object.assign(o, patch);
  emit('object', { id, patch });
  if (record) commit(label, { structural: false });
}

export function updateMany(ids, patchFn, { label = 'Gewijzigd' } = {}) {
  ids.forEach((id, i) => {
    const o = getObj(id);
    if (!o) return;
    const patch = typeof patchFn === 'function' ? patchFn(o, i) : patchFn;
    Object.assign(o, patch);
    emit('object', { id, patch });
  });
  commit(label, { structural: false });
}

export function removeObjects(ids) {
  const kill = new Set(ids);
  // kinderen meenemen
  let grew = true;
  while (grew) {
    grew = false;
    for (const o of state.doc.objects) if (o.parent && kill.has(o.parent) && !kill.has(o.id)) { kill.add(o.id); grew = true; }
  }
  state.doc.objects = state.doc.objects.filter((o) => !kill.has(o.id));
  state.selection = state.selection.filter((id) => !kill.has(id));
  emit('doc', { reason: 'remove', ids: [...kill] });
  emit('selection', state.selection);
  commit(`${kill.size} verwijderd`);
}

export function duplicateObjects(ids, offset = [0.5, 0, 0]) {
  const src = ids.map(getObj).filter(Boolean);
  const map = new Map();
  const out = [];
  const take = (o) => {
    const n = JSON.parse(JSON.stringify(o));
    n.id = newId(o.type === 'fixture' ? 'f' : 'o');
    map.set(o.id, n.id);
    out.push(n);
    return n;
  };
  src.forEach((o) => {
    const n = take(o);
    if (!o.parent || !ids.includes(o.parent)) n.position = [o.position[0] + offset[0], o.position[1] + offset[1], o.position[2] + offset[2]];
    // kinderen van gedupliceerde trussen ook dupliceren
    if (o.type !== 'fixture') children(o.id).forEach((c) => { if (!ids.includes(c.id)) take(c); });
  });
  out.forEach((n) => { if (n.parent && map.has(n.parent)) n.parent = map.get(n.parent); });
  let fid = nextFid();
  out.filter((n) => n.type === 'fixture').forEach((n) => { n.fid = fid++; n.address = null; });
  state.doc.objects.push(...out);
  emit('doc', { reason: 'add', ids: out.map((o) => o.id) });
  select(out.filter((n) => !n.parent || !map.has(src.find((s) => map.get(s.id) === n.id)?.parent)).map((n) => n.id));
  commit('Gedupliceerd');
  return out;
}

// ---------- Patch ----------
export function footprint(o) {
  const t = getType(o.typeId);
  return t.channels.length;
}

export function patchConflicts() {
  // geeft Set van fixture-ids met overlappende adressen
  const byUni = new Map();
  const bad = new Set();
  for (const f of fixtures()) {
    if (!f.universe || !f.address) continue;
    const start = f.address, end = f.address + footprint(f) - 1;
    if (end > 512) bad.add(f.id);
    const list = byUni.get(f.universe) || [];
    for (const g of list) {
      // zelfde soort lamp op precies hetzelfde adres = parallel (bv. zaallicht: 3 lampen op 1 kanaal), geen conflict
      if (start === g.start && f.typeId === g.typeId) continue;
      if (start <= g.end && end >= g.start) { bad.add(f.id); bad.add(g.id); }
    }
    list.push({ id: f.id, start, end, typeId: f.typeId });
    byUni.set(f.universe, list);
  }
  return bad;
}

export function findFreeAddress(universe, count, from = 1) {
  const used = [];
  for (const f of fixtures()) if (f.universe === universe && f.address) used.push([f.address, f.address + footprint(f) - 1]);
  used.sort((a, b) => a[0] - b[0]);
  let a = from;
  for (;;) {
    if (a + count - 1 > 512) return null;
    const hit = used.find(([s, e]) => a <= e && a + count - 1 >= s);
    if (!hit) return a;
    a = hit[1] + 1;
  }
}

// Patch een lijst fixtures opeenvolgend vanaf universe/adres (slaat bezette adressen over)
export function autoPatch(ids, universe, start = 1) {
  let u = universe, a = start;
  const list = ids.map(getObj).filter((o) => o && o.type === 'fixture');
  list.forEach((f) => { f.universe = null; f.address = null; });
  for (const f of list) {
    const n = footprint(f);
    let free = findFreeAddress(u, n, a);
    while (free == null) { u++; a = 1; free = findFreeAddress(u, n, a); }
    f.universe = u; f.address = free; a = free + n;
    emit('object', { id: f.id, patch: { universe: u, address: free } });
  }
  commit('Gepatcht', { structural: false });
}
