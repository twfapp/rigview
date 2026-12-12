// RigView – een fixture uit de ingebouwde bibliotheek in "Mijn bibliotheek" zetten.
import { rebuildTypes, emit, state } from '../../core/store.js';
import { addToLibrary } from '../../core/userLibrary.js';
import { loadFixtureCatalog, catalogTypes } from '../../io/catalog.js';
import { toast } from '../../ui/dom.js';
import { applySlots } from './realModels.js';

// Geeft de types (alle modes) terug; de eerste is de standaardmode
export async function importCatalog(id, { quiet = false } = {}) {
  const cat = await loadFixtureCatalog();
  const entry = cat.byId.get(id);
  if (!entry) throw new Error('fixture niet gevonden');
  const types = catalogTypes(entry);
  if (types.some((t) => !state.types.has(t.id))) {
    addToLibrary(types);
    rebuildTypes();
    emit('doc', { reason: 'types' });
    emit('library');
  }
  if (!quiet) toast(`${entry.name} staat in Mijn bibliotheek (${types.length} mode${types.length === 1 ? '' : 's'})`);
  return types;
}

// Lampen die al in Mijn bibliotheek staan, krijgen de nieuwste wiel- en gobodata uit de bibliotheek
// (bv. na een update met betere kleuren/gobo's). DMX-kanalen, 3D-model en eigen wijzigingen blijven staan.
export async function refreshCatalogTypes() {
  const { loadLibrary } = await import('../../core/userLibrary.js');
  const lib = loadLibrary().filter((t) => t.catalog?.id && !t.edited);
  if (!lib.length) return 0;
  const cat = await loadFixtureCatalog();
  const upd = [];
  for (const t of lib) {
    const entry = cat.byId.get(t.catalog.id);
    if (!entry) continue;
    const strip = (n) => String(n || '').replace(/\s*\(≈\)\s*$/, '');
    const all = catalogTypes(entry);
    const fresh0 = all.find((x) => x.id === t.id || x.catalog?.mode === t.catalog.mode) || all.find((x) => strip(x.catalog?.mode) === strip(t.catalog.mode));
    // mode hernoemd (bv. geschat '20 kanalen (≈)' → exact '20 kanalen (zoals Hog)'): zelfde aantal kanalen + exact
    const fresh1 = fresh0 || (!t.catalog.mode?.includes('≈') ? null : all.find((x) => x.exact && x.channels.length === t.channels.length));
    if (!fresh1) continue;
    // exacte handgemaakte profielen met echte GDTF-afbeeldingen: bereiken uit RigView, plaatjes van de fabrikant
    const viaSlots = !!(t.gdtfSlots && fresh1.exact);
    const fresh = viaSlots ? applySlots({ ...fresh1, gdtfSlots: t.gdtfSlots }) : fresh1;
    const keys = (t.gdtfWheels && !viaSlots) || t.wheelsEdited ? ['shutterMap', 'frostFrom'] : ['wheel', 'gobo', 'gobo2', 'shutterMap', 'prismMap', 'frostFrom', 'beam', 'goboRotMode', 'prismSpin', 'goboRotMap', 'prismRotMap', 'goboRotFnMap', 'exact']; // GDTF-wielen niet overschrijven
    // kanaalfuncties ook verversen (betere herkenning), maar alleen als de indeling even lang is
    const sameLen = fresh.channels.length === t.channels.length;
    const chChanged = sameLen && JSON.stringify(fresh.channels) !== JSON.stringify(t.channels);
    if (!chChanged && fresh.catalog?.mode === t.catalog.mode && fresh.name === t.name && keys.every((k) => JSON.stringify(fresh[k] ?? null) === JSON.stringify(t[k] ?? null))) continue;
    const n = { ...t };
    keys.forEach((k) => { if (fresh[k] !== undefined) n[k] = fresh[k]; else delete n[k]; });
    if (chChanged) n.channels = fresh.channels;
    if (fresh.catalog?.mode !== t.catalog.mode) n.catalog = { ...t.catalog, mode: fresh.catalog.mode };
    n.name = fresh.name; // modelnaam volgt de catalogus (bv. 'ERO 150BSW (MKII)'), zodat modes onder één lamp staan
    upd.push(n);
  }
  if (upd.length) addToLibrary(upd);
  // dubbele kopieën (zelfde catalogus-mode onder een oud id) opruimen; lampen in het ontwerp gaan naar het actuele id
  const { saveLibrary } = await import('../../core/userLibrary.js');
  const all = loadLibrary(); const keep = new Map(); const alias = new Map();
  for (const t of all) {
    if (!t.catalog?.id) continue;
    const k = `${t.catalog.id}|${t.name}|${t.channels.length}`;
    const cur = keep.get(k);
    if (!cur) { keep.set(k, t); continue; }
    const entry = cat.byId.get(t.catalog.id);
    const ids = new Set(entry ? catalogTypes(entry).map((x) => x.id) : []);
    const [win, lose] = ids.has(t.id) && !ids.has(cur.id) ? [t, cur] : [cur, t];
    keep.set(k, win); alias.set(lose.id, win.id);
  }
  if (alias.size) {
    saveLibrary(all.filter((t) => !alias.has(t.id)));
    for (const o of state.doc.objects) if (alias.has(o.typeId)) o.typeId = alias.get(o.typeId);
  }
  if (upd.length || alias.size) { rebuildTypes(); emit('doc', { reason: 'types' }); emit('library'); }
  return upd.length + alias.size;
}
