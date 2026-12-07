// RigView – een fixture uit de ingebouwde Open Fixture Library in "Mijn bibliotheek" zetten.
import { rebuildTypes, emit, state } from '../../core/store.js';
import { addToLibrary } from '../../core/userLibrary.js';
import { oflFixture } from '../../io/sources.js';
import { convertOfl } from '../../io/ofl.js';
import { toast } from '../../ui/dom.js';

// Geeft de types (alle modes) terug; de eerste is de standaardmode
export async function importOfl(path, { quiet = false } = {}) {
  const r = await oflFixture(path);
  const types = convertOfl(r.fixture, r.manufacturer, path);
  // al eerder toegevoegd? dan niets dubbel doen
  const fresh = types.filter((t) => !state.types.has(t.id));
  if (fresh.length) {
    addToLibrary(types);
    rebuildTypes();
    emit('doc', { reason: 'types' });
    emit('library');
  }
  if (!quiet) toast(`${r.fixture.name} staat in Mijn bibliotheek (${types.length} mode${types.length === 1 ? '' : 's'})`);
  return types;
}
