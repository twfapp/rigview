// RigView – zaal of decor uit een 3D-bestand toevoegen.
import { addObjects, select, commit } from '../../core/store.js';
import { h, modal, toast } from '../../ui/dom.js';
import { storeModels } from '../../three/gdtfModels.js';
import { UNITS } from '../../three/venueModel.js';

const EXTS = ['glb', 'gltf', 'obj', '3ds', 'dae', 'fbx', 'stl'];

async function pickFile() {
  if (window.rigview?.importFile) {
    const r = await window.rigview.importFile({ title: 'Zaal of decor (3D) importeren', filters: [{ name: '3D-model', extensions: EXTS }] });
    return r ? { name: r.name, data: r.data } : null;
  }
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = EXTS.map((e) => `.${e}`).join(',');
    inp.onchange = async () => { const f = inp.files[0]; res(f ? { name: f.name, data: await f.arrayBuffer() } : null); };
    inp.click();
  });
}

function hash(u8) {
  let x = 2166136261;
  const step = Math.max(1, Math.floor(u8.length / 200000));
  for (let i = 0; i < u8.length; i += step) { x ^= u8[i]; x = Math.imul(x, 16777619); }
  return (x >>> 0).toString(36) + u8.length.toString(36);
}

export async function importVenueModel() {
  const f = await pickFile();
  if (!f) return;
  const ext = f.name.split('.').pop().toLowerCase();
  if (!EXTS.includes(ext)) { toast(`Formaat .${ext} wordt niet ondersteund. Gebruik ${EXTS.join(', ')}.`, 5000); return; }
  const u8 = new Uint8Array(f.data);
  if (u8.length > 150e6) { toast('Bestand is groter dan 150 MB; exporteer een lichtere versie.', 5000); return; }
  const unit = h('select', { class: 'inp' }, ...Object.entries(UNITS).map(([k, v]) => h('option', { value: k }, v)));
  const zUp = h('input', { type: 'checkbox', checked: ext === '3ds' || ext === 'stl' });
  const center = h('input', { type: 'checkbox', checked: true });
  const name = h('input', { class: 'inp', value: f.name.replace(/\.[^.]+$/, '') });
  modal({
    title: 'Zaal of decor importeren',
    body: h('div', { class: 'venue-form' },
      h('p', { class: 'hint' }, `${f.name} · ${(u8.length / 1e6).toFixed(1)} MB. Tip uit SketchUp/Vectorworks: exporteer als .dae, .obj of .glb. Lampen kun je er gewoon in hangen; bundels vallen op de wanden en vloeren van het model.`),
      h('label', {}, 'Naam', name),
      h('label', {}, 'Eenheid in het bestand', unit),
      h('label', { class: 'check' }, zUp, 'Z is boven (SketchUp-, 3ds- en CAD-bestanden; staat het model op z\'n kant, verander dit)'),
      h('label', { class: 'check' }, center, 'Midden van het model op het nulpunt, onderkant op de vloer')),
    actions: [
      { label: 'Annuleren' },
      { label: 'Importeren', primary: true, onClick: () => {
        const key = `venue-${hash(u8)}.${ext}`;
        storeModels({ [key]: u8 });
        const [o] = addObjects([{ type: 'model', name: name.value || '3D-model', position: [0, 0, 0], rotation: [0, 0, 0], modelKey: key, ext, unit: unit.value, zUp: zUp.checked, center: center.checked, scale: 1, venue: true, locked: true }], { record: false }) || [];
        commit('3D-model geïmporteerd');
        if (o) select([o.id]);
        toast('Model staat erin (vergrendeld). Klopt de grootte niet? Pas in Eigenschappen de eenheid/schaal aan.', 5000);
      } },
    ],
  });
}
