// RigView – MVR openen (lampen, trussen en decor toevoegen aan het ontwerp) en MVR opslaan.
import { state, getType, addObjects, rebuildTypes, emit, nextFid, catalogDefaults } from '../../core/store.js';
import { addToLibrary } from '../../core/userLibrary.js';
import { storeModels } from '../../three/gdtfModels.js';
import { parseGdtf } from '../../io/gdtf.js';
import { buildMvr, readMvr, fromMvrMatrix, gdtfBlockSize } from '../../io/mvr.js';
import { h, toast, modal } from '../../ui/dom.js';

function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }

export async function exportMvr() {
  const { zip, counts } = buildMvr(state.doc.objects, getType, { name: state.doc.name || 'RigView' });
  const name = `${state.doc.name || 'Ontwerp'}.mvr`;
  if (window.rigview?.exportFile) {
    const r = await window.rigview.exportFile({ defaultName: name, data: b64(zip), encoding: 'base64', filters: [{ name: 'MVR', extensions: ['mvr'] }] });
    if (r) toast(`MVR opgeslagen: ${counts.fixtures} lampen, ${counts.parts - counts.fixtures} trussen/decor`, 3500);
    return r;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return true;
}

// lamptype zoeken: eerst de GDTF uit de MVR, dan Mijn bibliotheek op naam, anders generiek
function typeFor(item, gdtf, cache, report) {
  const specKey = (item.spec || '').split('/').pop().toLowerCase();
  const withExt = specKey.endsWith('.gdtf') ? specKey : `${specKey}.gdtf`;
  if (item.rvType && state.types.has(item.rvType)) return item.rvType; // uit RigView zelf
  const ck = `${withExt}|${item.mode}`;
  if (cache.has(ck)) return cache.get(ck);
  let id = null;
  const bytes = gdtf.get(withExt);
  if (bytes) {
    try {
      const types = parseGdtf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), withExt);
      storeModels(types.modelFiles);
      addToLibrary(types);
      rebuildTypes();
      const pick = types.find((t) => t.gdtf.mode === item.mode) || types[0];
      id = pick.id;
      report.gdtf.add(pick.gdtf.longName);
    } catch (e) { report.failed.add(`${withExt}: ${e.message}`); }
  }
  if (!id) {
    // naam uit 'Merk@Model@Revisie.gdtf'
    const parts = specKey.replace(/\.gdtf$/, '').split('@');
    const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const model = norm(parts[1] || parts[0]);
    const man = parts.length > 1 ? norm(parts[0]) : '';
    const cands = [...state.types.values()].filter((t) => model.length > 2 && norm(String(t.name).split(' · ')[0]).includes(model) && (!man || man === 'generic' || norm(t.manufacturer).includes(man) || man.includes(norm(t.manufacturer))));
    const pick = cands.find((t) => norm(String(t.name).split(' · ')[1]) === norm(item.mode)) || cands[0];
    if (pick) { id = pick.id; report.matched.add(pick.name); }
  }
  if (!id) { id = 'gen-dimmer-par64'; report.generic.add(item.spec || item.name || '?'); }
  cache.set(ck, id);
  return id;
}

export function importMvrBytes(bytes, fileName = '') {
  const { items, gdtf } = readMvr(bytes);
  const cache = new Map();
  const report = { gdtf: new Set(), matched: new Set(), generic: new Set(), failed: new Set(), skipped: 0 };
  const objs = [];
  let fid = nextFid();
  const usedFid = new Set(state.doc.objects.filter((o) => o.type === 'fixture').map((o) => o.fid));
  for (const it of items) {
    if (it.tag === 'Fixture') {
      const typeId = typeFor(it, gdtf, cache, report);
      const pr = fromMvrMatrix(it.matrix, { fixture: true });
      let n = parseInt(it.fid, 10);
      if (!(n > 0) || usedFid.has(n)) { while (usedFid.has(fid)) fid++; n = fid++; }
      usedFid.add(n);
      const o = { type: 'fixture', typeId, name: it.name || '', fid: n, parent: null, position: pr.position, rotation: pr.rotation, hang: pr.hang, universe: it.address?.universe || null, address: it.address?.address || null };
      if (it.focus) o.focus = [it.focus.x / 1000, it.focus.z / 1000, -it.focus.y / 1000].map((v) => +v.toFixed(3));
      objs.push(o);
    } else if (it.tag === 'Truss') {
      const pr = fromMvrMatrix(it.matrix);
      const g = gdtf.get((it.spec || '').split('/').pop().toLowerCase());
      const sz = g ? gdtfBlockSize(g) : null;
      const L = sz ? Math.max(sz[0], sz[1], sz[2]) : 3;
      const d = catalogDefaults('truss');
      objs.push({ type: 'truss', ...d, name: it.name || 'Truss', length: +L.toFixed(3), position: pr.position, rotation: pr.rotation });
    } else if (it.tag === 'SceneObject') {
      const g = gdtf.get((it.spec || '').split('/').pop().toLowerCase());
      const sz = g ? gdtfBlockSize(g) : null;
      if (!sz) { report.skipped++; continue; }
      const pr = fromMvrMatrix(it.matrix);
      const [w, dpt, hg] = sz;
      // MVR-blok is gecentreerd, RigView-blok staat op zijn onderkant
      pr.position[1] = +(pr.position[1] - hg / 2).toFixed(4);
      objs.push({ type: 'box', ...catalogDefaults('box'), name: it.name || 'Decor', width: +w.toFixed(3), depth: +dpt.toFixed(3), height: +hg.toFixed(3), position: pr.position, rotation: pr.rotation });
    } else report.skipped++;
  }
  if (!objs.length) throw new Error('geen lampen, trussen of decor gevonden');
  addObjects(objs);
  emit('library');
  const nFx = objs.filter((o) => o.type === 'fixture').length;
  const lines = [
    `${nFx} lampen, ${objs.filter((o) => o.type === 'truss').length} trussen, ${objs.filter((o) => o.type === 'box').length} decorstukken toegevoegd${fileName ? ` uit ${fileName}` : ''}.`,
    report.gdtf.size ? `Fixtures uit de GDTF-bestanden in de MVR: ${[...report.gdtf].join(', ')}.` : '',
    report.matched.size ? `Gevonden in je bibliotheek: ${[...report.matched].join(', ')}.` : '',
    report.generic.size ? `Niet gevonden, tijdelijk als generieke PAR geplaatst (later via Type wijzigen aanpassen): ${[...report.generic].join(', ')}.` : '',
    report.failed.size ? `GDTF niet te lezen: ${[...report.failed].join(' · ')}.` : '',
    report.skipped ? `${report.skipped} onderdelen overgeslagen (eigen 3D-modellen worden nog niet uit MVR geladen).` : '',
  ].filter(Boolean);
  modal({ title: 'MVR geïmporteerd', body: h('div', {}, ...lines.map((l) => h('p', {}, l))), actions: [{ label: 'Oké', primary: true }] });
  return { objects: objs, report };
}

export async function importMvr() {
  const run = (name, data) => { try { importMvrBytes(new Uint8Array(data), name); } catch (e) { toast(`MVR openen lukte niet: ${e.message}`, 6000); } };
  if (window.rigview?.importFile) {
    const r = await window.rigview.importFile({ title: 'MVR importeren', filters: [{ name: 'MVR', extensions: ['mvr'] }] });
    if (r) run(r.name, r.data);
    return;
  }
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.mvr';
  inp.onchange = async () => { const f = inp.files[0]; if (f) run(f.name, await f.arrayBuffer()); };
  inp.click();
}
