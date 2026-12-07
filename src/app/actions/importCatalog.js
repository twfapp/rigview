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
