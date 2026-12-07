// RigView – één fixture van GDTF Share downloaden en in "Mijn bibliotheek" zetten.
import { rebuildTypes, emit, state } from '../../core/store.js';
import { addToLibrary, loadLibrary } from '../../core/userLibrary.js';
import { gsDownload } from '../../io/sources.js';
import { storeModels } from '../../three/gdtfModels.js';
import { parseGdtf } from '../../io/gdtf.js';
import { toast } from '../../ui/dom.js';

export async function importGdtfShare(item, { quiet = false } = {}) {
  // al eerder gedownload? dan niet opnieuw
  const have = loadLibrary().filter((t) => t.gdtf?.rid === item.rid);
  if (have.length) return have;
  if (!quiet) toast(`${item.fixture} downloaden…`, 1500);
  const data = await gsDownload(item.rid);
  const types = parseGdtf(data, `${item.manufacturer} ${item.fixture}.gdtf`);
  storeModels(types.modelFiles);
  types.forEach((t) => (t.gdtf.rid = item.rid));
  addToLibrary(types);
  rebuildTypes();
  emit('doc', { reason: 'types' });
  emit('library');
  toast(`${item.fixture} staat in Mijn bibliotheek (${types.length} modes)`);
  return types;
}
