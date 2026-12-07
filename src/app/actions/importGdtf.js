// RigView – GDTF-bestanden importeren in "Mijn bibliotheek".
import { rebuildTypes, emit } from '../../core/store.js';
import { addToLibrary } from '../../core/userLibrary.js';
import { storeModels } from '../../three/gdtfModels.js';
import { parseGdtf } from '../../io/gdtf.js';
import { toast } from '../../ui/dom.js';

export async function importGdtfFiles(files) {
  // files: [{ name, data: ArrayBuffer }]
  let count = 0;
  const done = [];
  const failed = [];
  for (const f of files) {
    try {
      const types = parseGdtf(f.data, f.name);
      storeModels(types.modelFiles);
      addToLibrary(types);
      count += types.length;
      done.push(types[0].gdtf.longName);
    } catch (e) {
      failed.push(`${f.name}: ${e.message}`);
    }
  }
  rebuildTypes();
  emit('doc', { reason: 'types' });
  emit('library');
  if (done.length) toast(`${done.join(', ')} geïmporteerd (${count} mode${count === 1 ? '' : 's'})`, 3500);
  if (failed.length) toast(`Niet gelukt: ${failed.join(' · ')}`, 6000);
  return { count, failed };
}

export async function pickGdtf() {
  if (window.rigview?.importFile) {
    const r = await window.rigview.importFile({ title: 'GDTF-fixtures importeren', multi: true, filters: [{ name: 'GDTF', extensions: ['gdtf'] }] });
    if (!r) return;
    return importGdtfFiles(r);
  }
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.gdtf'; inp.multiple = true;
    inp.onchange = async () => {
      const files = await Promise.all([...inp.files].map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })));
      res(importGdtfFiles(files));
    };
    inp.click();
  });
}
