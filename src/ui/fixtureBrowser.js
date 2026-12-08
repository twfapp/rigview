// RigView – fixtures zoeken en toevoegen, direct in de app.
//  • Ingebouwde bibliotheek: ± 2200 fixtures uit QLC+ en Open Fixture Library, met afmetingen, gobo's en kleuren
//  • GDTF Share: officiële bestanden van fabrikanten (gratis account op gdtf-share.com)
import { h, clear, modal, toast, icon } from './dom.js';
import { rebuildTypes, emit } from '../core/store.js';
import { addToLibrary, loadLibrary } from '../core/userLibrary.js';
import { KINDS } from '../core/library.js';
import { getPrefs } from '../core/prefs.js';
import * as src from '../io/sources.js';
import { loadFixtureCatalog, catalogTypes } from '../io/catalog.js';
import { parseGdtf } from '../io/gdtf.js';
import { storeModels } from '../three/gdtfModels.js';

// zoektekst normaliseren: U`King → uking, Robin-600 → robin 600
const norm = (t) => String(t).toLowerCase().replace(/[-_]/g, ' ').replace(/[^a-z0-9 ]/g, '');
const pretty = (k) => k.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function addTypes(types) {
  addToLibrary(types);
  rebuildTypes();
  emit('doc', { reason: 'types' });
  emit('library');
}

export function openFixtureBrowser(startTab, selectId) {
  const prefs = getPrefs().sources;
  let tab = startTab === 'catalog' ? 'ofl' : (startTab || 'ofl');
  let q = '', man = '';
  let oflList = null, gsItems = null, gsUser = null;
  let selected = null; // { kind:'ofl'|'gdtf', item, types? }

  const tabs = h('div', { class: 'tabs', style: { padding: '0 0 0 0', background: 'transparent' } });
  const bar = h('div', { class: 'fb-bar' });
  const listEl = h('div', { class: 'fb-list' });
  const detail = h('div', { class: 'fb-detail' });
  const body = h('div', { class: 'fb' }, tabs, bar, h('div', { class: 'fb-main' }, listEl, detail));

  const inLib = new Set(loadLibrary().map((t) => t.catalog?.id || t.gdtf?.rid).filter(Boolean));

  function renderTabs() {
    clear(tabs).append(
      h('button', { class: `tab ${tab === 'ofl' ? 'on' : ''}`, onclick: () => { tab = 'ofl'; selected = null; render(); } }, 'Bibliotheek · ingebouwd'),
      h('button', { class: `tab ${tab === 'gdtf' ? 'on' : ''}`, onclick: () => { tab = 'gdtf'; selected = null; render(); } }, 'GDTF Share · officieel'));
  }

  function renderBar(mans) {
    const inp = h('input', { class: 'inp', placeholder: 'Zoek op naam of merk, bv. “uking”, “robin 600”, “par”…', value: q, style: { flex: 1 } });
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    inp.addEventListener('input', () => { q = inp.value.toLowerCase(); renderList(); });
    const sel = h('select', { class: 'inp', style: { width: '220px' }, onchange: (e) => { man = e.target.value; renderList(); } },
      h('option', { value: '' }, 'Alle merken'), ...(mans || []).map((m) => h('option', { value: m, selected: m === man }, m)));
    clear(bar).append(inp, sel);
    setTimeout(() => inp.focus(), 30);
  }

  function row(title, sub, onClick, isSel, added) {
    const r = h('div', { class: `fb-row ${isSel ? 'sel' : ''}`, onclick: onClick }, h('div', {}, h('b', {}, title), h('span', {}, sub)), added ? h('span', { class: 'fb-added' }, '✓ in bibliotheek') : null);
    return r;
  }

  // ---------- Ingebouwde bibliotheek ----------
  async function loadOfl() {
    clear(listEl).append(h('div', { class: 'empty' }, 'Bibliotheek laden…'));
    try { oflList = (await loadFixtureCatalog()).fixtures; } catch (e) {
      clear(listEl).append(h('div', { class: 'empty' }, h('b', {}, 'Kan de bibliotheek niet laden'), e.message));
      return;
    }
    const pre = selectId && oflList.find((f) => f.id === selectId);
    if (pre) { q = pre.name.toLowerCase(); selectId = null; }
    renderBar([...new Set(oflList.map((f) => f.manufacturer))].sort((a, b) => a.localeCompare(b)));
    if (pre) pickOfl(pre); else renderList();
  }

  function renderOflList() {
    const words = q.split(/\s+/).filter(Boolean);
    const res = oflList.filter((f) => (!man || f.manufacturer === man) && words.every((w) => norm(`${f.manufacturer} ${f.name} ${f.category}`).includes(norm(w))));
    clear(listEl).append(h('div', { class: 'fb-count' }, `${res.length} fixtures`),
      ...res.slice().sort((a, b) => `${a.manufacturer} ${a.name}`.localeCompare(`${b.manufacturer} ${b.name}`, 'nl', { sensitivity: 'base', numeric: true })).slice(0, 400).map((f) => row(f.name, `${f.manufacturer} · ${f.category}`, () => pickOfl(f), selected?.item === f, inLib.has(f.id))));
    if (res.length > 400) listEl.append(h('div', { class: 'hint', style: { padding: '8px' } }, 'Verfijn je zoekopdracht om meer te zien.'));
  }

  function pickOfl(f) {
    selected = { kind: 'ofl', item: f, types: catalogTypes(f) };
    renderList();
    renderDetail();
  }

  // ---------- GDTF Share ----------
  async function loadGdtf() {
    if (!src.hasGdtfShare()) { clear(listEl).append(h('div', { class: 'empty' }, h('b', {}, 'Alleen in de Mac-app'), 'GDTF Share werkt in de geïnstalleerde app.')); clear(bar); return; }
    const st = await src.gsStatus().catch(() => ({ saved: false }));
    if (!st.saved && !gsUser) return renderLogin();
    gsUser = st.user || gsUser;
    clear(listEl).append(h('div', { class: 'empty' }, 'Lijst van GDTF Share laden… (eerste keer kan even duren)'));
    try { gsItems = await src.gsList(); } catch (e) {
      clear(listEl).append(h('div', { class: 'empty' }, h('b', {}, 'Ophalen mislukt'), e.message, h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn sm', onclick: () => renderLogin() }, 'Opnieuw inloggen'))));
      return;
    }
    renderBar([...new Set(gsItems.map((f) => f.manufacturer))].sort((a, b) => a.localeCompare(b)));
    renderList();
  }

  function renderLogin() {
    clear(bar);
    const u = h('input', { class: 'inp', placeholder: 'Gebruikersnaam (gdtf-share.com)' });
    const p = h('input', { class: 'inp', type: 'password', placeholder: 'Wachtwoord' });
    [u, p].forEach((i) => i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); }));
    const msg = h('div', { class: 'hint' });
    const go = async () => {
      msg.textContent = 'Inloggen…';
      try { await src.gsLogin(u.value.trim(), p.value, true); gsUser = u.value.trim(); toast('Ingelogd bij GDTF Share'); import('./account.js').then((m) => m.refreshAccount()); loadGdtf(); import('../core/gdtfShareIndex.js').then((m) => m.loadGsIndex(true)); } catch (e) { msg.textContent = e.message; msg.style.color = 'var(--bad)'; }
    };
    clear(listEl).append(h('div', { style: { padding: '18px', display: 'grid', gap: '10px', maxWidth: '360px' } },
      h('b', {}, 'Inloggen bij GDTF Share'),
      h('div', { class: 'hint' }, 'Eenmalig. RigView onthoudt je login versleuteld op deze Mac. Nog geen account? Maak gratis een account aan op gdtf-share.com.'),
      u, p, h('div', { class: 'btns' }, h('button', { class: 'btn primary', onclick: go }, 'Inloggen'),
        h('button', { class: 'btn', onclick: () => window.rigview?.openExternal('https://gdtf-share.com') }, 'Account aanmaken')), msg));
    clear(detail);
  }

  function renderGsList() {
    const words = q.split(/\s+/).filter(Boolean);
    const res = gsItems.filter((f) => (!man || f.manufacturer === man) && words.every((w) => norm(`${f.manufacturer} ${f.fixture}`).includes(norm(w))));
    clear(listEl).append(h('div', { class: 'fb-count' }, `${res.length} fixtures · ingelogd als ${gsUser || '?'}`, h('button', { class: 'btn sm', style: { marginLeft: '8px' }, onclick: async () => { await src.gsLogout(); gsUser = null; renderLogin(); } }, 'Uitloggen')),
      ...res.slice().sort((a, b) => `${a.manufacturer} ${a.fixture}`.localeCompare(`${b.manufacturer} ${b.fixture}`, 'nl', { sensitivity: 'base', numeric: true })).slice(0, 300).map((f) => row(f.fixture, `${f.manufacturer} · rev ${f.revision || '-'}`, () => { selected = { kind: 'gdtf', item: f }; renderList(); renderDetail(); }, selected?.item === f, inLib.has(f.rid))));
  }

  // ---------- details ----------
  function renderDetail() {
    clear(detail);
    if (!selected) return detail.append(h('div', { class: 'empty' }, h('b', {}, 'Kies een fixture'), 'Je ziet hier de modes en kanalen.'));
    if (selected.kind === 'ofl') {
      const t = selected.types;
      const f = selected.item;
      const p = f.physical || {};
      const spec = (label, v) => (v ? h('div', { class: 'fb-spec' }, h('span', {}, label), h('b', {}, v)) : null);
      const goboCount = Math.max(0, ...t.map((m) => (m.gobo || []).filter((g) => g.img).length));
      const colors = (t.find((m) => m.wheel)?.wheel || []).map((w) => w.color).filter((c, i, a) => a.indexOf(c) === i).slice(0, 14);
      detail.append(
        h('div', { class: 'ph', style: { padding: '0 0 10px' } }, h('div', { class: 'kind' }, f.manufacturer), h('div', { class: 'title' }, f.name)),
        h('div', { class: 'fb-specs' },
          spec('Soort', KINDS[f.kind]),
          spec('Afmetingen', p.width ? `${p.width} × ${p.height} × ${p.depth} mm` : null),
          spec('Gewicht', p.weight ? `${p.weight} kg` : null),
          spec('Vermogen', p.power ? `${p.power} W` : null),
          spec('Lichtbron', p.lamp || null),
          spec('Lichtstroom', p.lumens ? `${p.lumens.toLocaleString('nl-NL')} lm` : `± ${t[0].lumens.toLocaleString('nl-NL')} lm (geschat)`),
          spec('Bundel', `${t[0].beam.min}${t[0].beam.max !== t[0].beam.min ? '–' + t[0].beam.max : ''}°`),
          spec('Pan / tilt', /moving/.test(f.kind) ? `${t[0].pan}° / ${t[0].tilt}°` : null),
          spec('Gobo\'s', goboCount ? `${goboCount}` : null)),
        colors.length ? h('div', { class: 'swatches', style: { margin: '6px 0 10px' } }, ...colors.map((c) => h('div', { class: 'sw', style: { background: c } }))) : null,
        h('div', { class: 'group-h', style: { padding: '6px 0' } }, `${t.length} mode(s)`),
        ...t.map((m) => h('div', { class: 'fb-mode' }, h('b', {}, m.name.split(' · ').pop()), h('span', {}, `${m.channels.length} kanalen`))),
        h('div', { class: 'btns', style: { marginTop: '12px' } },
          h('button', { class: 'btn primary', onclick: async () => {
            const { importCatalog } = await import('../app/actions/importCatalog.js');
            await importCatalog(f.id); inLib.add(f.id); renderList();
          } }, icon('plus'), 'Toevoegen aan Mijn bibliotheek')),
        h('p', { class: 'hint' }, `Bron: ${f.source === 'qlc' ? 'QLC+ fixture library' : 'Open Fixture Library'}. Controleer bij twijfel de kanalen in de Fixture-editor.`));
    } else {
      const f = selected.item;
      const btn = h('button', { class: 'btn primary', onclick: async () => {
        btn.disabled = true; btn.textContent = 'Downloaden…';
        try {
          const data = await src.gsDownload(f.rid);
          const types = parseGdtf(data, `${f.manufacturer} ${f.fixture}.gdtf`);
          storeModels(types.modelFiles);
          types.forEach((t) => (t.gdtf.rid = f.rid));
          addTypes(types); inLib.add(f.rid); renderList();
          toast(`${f.fixture} toegevoegd (${types.length} modes)`);
        } catch (e) { toast(`Mislukt: ${e.message}`, 5000); }
        btn.disabled = false; btn.textContent = 'Downloaden en toevoegen';
      } }, 'Downloaden en toevoegen');
      detail.append(
        h('div', { class: 'ph', style: { padding: '0 0 10px' } }, h('div', { class: 'kind' }, f.manufacturer), h('div', { class: 'title' }, f.fixture)),
        h('div', { class: 'hint', style: { marginBottom: '8px' } }, `Revisie ${f.revision || '-'}${f.date ? ' · ' + new Date(f.date * 1000 || f.date).toLocaleDateString('nl-NL') : ''}`),
        ...(f.modes || []).map((m) => h('div', { class: 'fb-mode' }, h('span', {}, m))),
        h('div', { class: 'btns', style: { marginTop: '12px' } }, btn));
    }
  }

  function renderList() {
    if (tab === 'ofl' && oflList) renderOflList();
    if (tab === 'gdtf' && gsItems) renderGsList();
  }

  function render() {
    renderTabs();
    clear(bar); clear(listEl); clear(detail);
    renderDetail();
    if (tab === 'ofl') { if (oflList) { renderBar([...new Set(oflList.map((f) => f.manufacturer))].sort()); renderList(); } else loadOfl(); }
    else loadGdtf();
  }

  render();
  modal({ title: 'Fixtures zoeken', wide: true, body, actions: [{ label: 'Klaar', primary: true }] });
}
