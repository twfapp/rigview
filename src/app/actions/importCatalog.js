// RigView – een fixture uit de ingebouwde bibliotheek in "Mijn bibliotheek" zetten.
import { rebuildTypes, emit, state } from '../../core/store.js';
import { addToLibrary } from '../../core/userLibrary.js';
import { loadFixtureCatalog, catalogTypes } from '../../io/catalog.js';
import { toast } from '../../ui/dom.js';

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
  const lib = loadLibrary().filter((t) => t.catalog?.id && !t.edited && !t.realModel); // GDTF-wielen niet overschrijven
  if (!lib.length) return 0;
  const cat = await loadFixtureCatalog();
  const upd = [];
  for (const t of lib) {
    const entry = cat.byId.get(t.catalog.id);
    if (!entry) continue;
    const fresh = catalogTypes(entry).find((x) => x.id === t.id || x.catalog?.mode === t.catalog.mode);
    if (!fresh) continue;
    const keys = ['wheel', 'gobo', 'gobo2', 'shutterMap'];
    if (keys.every((k) => JSON.stringify(fresh[k] ?? null) === JSON.stringify(t[k] ?? null))) continue;
    const n = { ...t };
    keys.forEach((k) => { if (fresh[k] !== undefined) n[k] = fresh[k]; else delete n[k]; });
    upd.push(n);
  }
  if (upd.length) { addToLibrary(upd); rebuildTypes(); emit('doc', { reason: 'types' }); emit('library'); }
  return upd.length;
}
