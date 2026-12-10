// RigView – "Change type": de geselecteerde lampen een ander fixturetype/mode geven (patch blijft),
// en alle lampen van hetzelfde type selecteren.
import { h, modal, toast } from '../../ui/dom.js';
import { state, getType, getObj, select, updateMany, rebuildTypes, emit, newId } from '../../core/store.js';
import { addToLibrary, loadLibrary } from '../../core/userLibrary.js';
import { loadFixtureCatalog } from '../../io/catalog.js';

const fx = (ids) => ids.map(getObj).filter((o) => o && o.type === 'fixture');

export function selectSameType(id) {
  const o = getObj(id);
  if (!o) return;
  const ids = state.doc.objects.filter((x) => x.type === 'fixture' && x.typeId === o.typeId && !x.locked).map((x) => x.id);
  select(ids);
  toast(`${ids.length}× ${getType(o.typeId)?.name || ''} geselecteerd`);
}

// patch-overlap na het wisselen (andere footprint)
function conflicts(list, newCh) {
  const used = new Map();
  for (const o of state.doc.objects) {
    if (o.type !== 'fixture' || !o.universe || !o.address) continue;
    const n = list.includes(o) ? newCh : (getType(o.typeId)?.channels.length || 1);
    for (let a = o.address; a < o.address + n; a++) { const k = `${o.universe}.${a}`; used.set(k, (used.get(k) || 0) + 1); }
  }
  return list.filter((o) => { for (let a = o.address; a < o.address + newCh; a++) if ((used.get(`${o.universe}.${a}`) || 0) > 1) return true; return o.address + newCh - 1 > 512; });
}

export async function changeTypeDialog(ids = state.selection) {
  const list = fx(ids);
  if (!list.length) { toast('Selecteer eerst één of meer lampen'); return; }
  const cur = getType(list[0].typeId);
  const search = h('input', { class: 'inp', placeholder: 'Zoek merk of model…', value: (cur?.manufacturer || '') + ' ' + String(cur?.name || '').split('·')[0].replace(/\(.*\)/, '').trim() });
  search.addEventListener('keydown', (e) => e.stopPropagation());
  const box = h('div', { class: 'ct-list' });
  const cat = await loadFixtureCatalog();
  let chosen = null;
  const info = h('div', { class: 'hint' });

  const draw = () => {
    const q = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (s) => q.every((w) => s.toLowerCase().includes(w));
    const rows = [];
    // al geladen types (Mijn bibliotheek, generiek, dit ontwerp)
    for (const t of state.types.values()) {
      const label = `${t.manufacturer || 'Generiek'} ${t.name}`;
      if (q.length && !hit(label)) continue;
      rows.push({ key: t.id, label: t.name, man: t.manufacturer || 'Generiek', ch: t.channels.length, src: t.catalog ? 'Mijn bibliotheek' : t.id.startsWith('gen-') ? 'Generiek' : 'Ontwerp', pick: async () => t.id });
      if (rows.length > 150) break;
    }
    // ingebouwde bibliotheek (wordt bij kiezen in Mijn bibliotheek gezet)
    if (q.length) for (const f of cat.fixtures) {
      if (!hit(`${f.manufacturer} ${f.name}`)) continue;
      for (const m of f.modes) {
        if (rows.some((r) => r.label.startsWith(f.name) && r.ch === m.channels.length && r.man === f.manufacturer)) continue;
        rows.push({ key: `${f.id}|${m.name}`, label: `${f.name} · ${m.name}`, man: f.manufacturer, ch: m.channels.length, src: 'Ingebouwd', pick: async () => {
          const { importCatalog } = await import('./importCatalog.js');
          const ts = await importCatalog(f.id, { quiet: true });
          return (ts.find((t) => t.catalog?.mode === m.name) || ts[0]).id;
        } });
      }
      if (rows.length > 250) break;
    }
    box.replaceChildren(...rows.slice(0, 250).map((r) => h('div', { class: `ct-row ${chosen?.key === r.key ? 'on' : ''}`, onclick: () => { chosen = r; draw(); info.textContent = `Nieuw type: ${r.man} ${r.label} (${r.ch} kanalen)`; } },
      h('span', { class: 'ct-man' }, r.man), h('span', { class: 'ct-name' }, r.label), h('span', { class: 'ct-ch' }, `${r.ch} kan.`), h('span', { class: 'ct-src' }, r.src))));
    if (!rows.length) box.append(h('div', { class: 'hint' }, 'Niets gevonden. Probeer alleen het model, bv. "ERO 150".'));
  };
  search.addEventListener('input', () => draw());
  draw();

  modal({
    title: `Type wijzigen · ${list.length} lamp${list.length === 1 ? '' : 'en'}`,
    wide: true,
    body: h('div', {},
      h('p', { class: 'hint' }, `Nu: ${cur?.manufacturer || ''} ${cur?.name || ''} (${cur?.channels.length} kanalen). Nummer, plek en patch-adres blijven hetzelfde.`),
      search, box, info),
    actions: [{ label: 'Annuleren' }, { label: 'Wijzigen', primary: true, onClick: () => {
      if (!chosen) { toast('Kies eerst een type'); return false; }
      apply(chosen);
    } }],
  });

  async function apply(ch) {
      const typeId = await ch.pick();
      const t = getType(typeId);
      updateMany(list.map((o) => o.id), { typeId }, { label: 'Type gewijzigd' });
      const bad = conflicts(list, t.channels.length);
      toast(bad.length ? `${list.length}× nu ${t.name}. Let op: ${bad.length} overlappen nu in de patch (meer kanalen) – kijk in het Patch-venster.` : `${list.length}× nu ${t.name}`, 6000);
      select(list.map((o) => o.id));
  }
}

// Fixturetype bewerken. all = alle lampen van dit type; anders een kopie alleen voor de selectie.
export async function editTypeOf(ids = state.selection, { all = true } = {}) {
  const list = fx(ids);
  if (!list.length) { toast('Selecteer eerst een lamp'); return; }
  const types = [...new Set(list.map((o) => o.typeId))];
  if (types.length > 1) toast('Je selectie heeft verschillende types; ik open het type van de eerste lamp', 5000);
  const t = getType(list[0].typeId);
  const { openFixtureEditor } = await import('../../ui/fixtureEditor.js');
  const inLib = loadLibrary().some((x) => x.id === t.id) || (state.doc.customTypes || []).some((x) => x.id === t.id && !x.embedded);
  if (all && inLib) { openFixtureEditor(t.id); return; }
  // kopie (alleen deze lampen, of een generiek type dat je niet direct kunt aanpassen)
  const copy = JSON.parse(JSON.stringify(t));
  copy.id = newId('t');
  copy.name = `${String(t.name).replace(/\s*\(aangepast\)$/, '')} (aangepast)`;
  copy.edited = true; copy.wheelsEdited = true;
  addToLibrary([copy]);
  rebuildTypes();
  const sel = all ? state.doc.objects.filter((o) => o.type === 'fixture' && o.typeId === t.id) : list;
  updateMany(sel.map((o) => o.id), { typeId: copy.id }, { label: 'Eigen kopie van type' });
  emit('library');
  toast(`${sel.length} lamp${sel.length === 1 ? '' : 'en'} gebruiken nu "${copy.name}". Pas hem aan en klik Opslaan.`, 6000);
  openFixtureEditor(copy.id);
}
