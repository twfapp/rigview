// RigView – Venster 'Bibliotheek': compacte boom Merk → Model → Mode, alles A–Z.
// Eén lijst voor alles: generiek (incl. zaallicht/werklicht), Mijn bibliotheek, de ingebouwde
// bibliotheek (± 2300 fixtures) en – na inloggen – heel GDTF Share. Bovenaan wissel je naar 'Objecten'
// (truss, toneel, decor). Slepen naar 3D, dubbelklik = toevoegen, rechtsklik = menu.
import { h, icon, clear, contextMenu, toast } from './dom.js';
import { state, on, emit, getType, select, rebuildTypes, fixtures } from '../core/store.js';
import { OBJECT_CATALOG, KINDS } from '../core/library.js';
import { loadFixtureCatalog, fixtureCatalog } from '../io/catalog.js';
import { gsIndex, gsIndexState, loadGsIndex } from '../core/gdtfShareIndex.js';
import { removeFromLibrary } from '../core/userLibrary.js';
import { registerPanel, renderPanel } from './docks.js';
import OFFICIAL_LIST from '../data/officialGdtf.json';

const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-_/`'’]/g, ' ').replace(/[^a-z0-9+ ]/g, '').replace(/\s+/g, ' ').trim();
// Zelfde merk met andere schrijfwijze samenvoegen (beamZ/BeamZ, ADJ/American DJ, …)
const MAN_ALIAS = {
  'adj': 'American DJ', 'american dj': 'American DJ', 'blizzard lighting': 'Blizzard', 'blizzard': 'Blizzard', 'elation professional': 'Elation', 'elation': 'Elation',
  'robe lighting': 'Robe', 'robe': 'Robe', 'clay paky': 'Clay Paky', 'claypaky': 'Clay Paky', 'martin professional': 'Martin', 'martin': 'Martin',
  'german light products': 'GLP', 'glp': 'GLP', 'pro lights': 'Prolights', 'prolights': 'Prolights', 'beamz': 'BeamZ', 'beamz pro': 'BeamZ Pro',
  'high end': 'High End Systems', 'high end systems': 'High End Systems', 'ayra': 'Ayra', 'ayrton': 'Ayrton', 'shehds': 'Shehds', 'chauvet': 'Chauvet',
};
const manCache = new Map();
const canonMan = (m) => {
  if (manCache.has(m)) return manCache.get(m);
  const n = norm(m);
  const out = MAN_ALIAS[n] || m;
  manCache.set(m, out);
  return out;
};
// merken die Floris het meest gebruikt: officiële GDTF-profielen krijgen voorrang
const TRUSTED = new Set(['Ayra', 'Prolights', 'Elation']);
// modelnaam zonder spaties/merk, voor vergelijken ('Astra Hybrid330' = 'AstraHybrid330')
const squash = (n) => norm(n).replace(/^(ayra|prolights|elation)\s+/, '').replace(/\s+/g, '');
const az = (a, b) => a.localeCompare(b, 'nl', { sensitivity: 'base', numeric: true });

const KIND_FILTERS = [
  ['', 'Alle soorten'], ['moving', 'Moving heads'], ['moving-spot', '· Spot / profiel'], ['moving-wash', '· Wash'], ['moving-beam', '· Beam'],
  ['led', 'LED (par, bar, flood)'], ['conv', 'Conventioneel (PAR, profiel, fresnel)'], ['effect', 'Blinder / strobe'], ['house', 'Zaal- en werklicht'],
];
const kindMatch = (kind, f) => {
  if (!f) return true;
  if (f === 'moving') return /^moving/.test(kind);
  if (f === 'led') return ['led-par', 'led-bar', 'flood'].includes(kind);
  if (f === 'conv') return ['par', 'profile', 'fresnel'].includes(kind);
  if (f === 'effect') return ['blinder', 'strobe'].includes(kind);
  if (f === 'house') return ['house', 'flood'].includes(kind);
  return kind === f;
};

const OBJ_GROUPS = [
  ['Rigging', ['truss', 'pipe']],
  ['Toneel & zaal', ['stage', 'floor', 'wall']],
  ['Decor & video', ['box', 'screen']],
  ['Mensen', ['person']],
  ['Instrumenten', ['prop']],
  ['Geluid', ['prop']],
  ['Podiumspullen', ['prop']],
];

export function initLibraryPanel(actions) {
  let mode = 'fixtures';
  let query = '';
  let kindF = '';
  const open = new Set(['__mine']); // opengeklapte merken/modellen
  let body = null;
  let searchInp = null;

  // ---------- data ----------
  // Een 'model' = één fixture met één of meer modes. Bronnen worden samengevoegd per merk.
  function buildModels() {
    const models = [];
    const typeModels = new Map(); // eigen/generieke types gegroepeerd op naam zonder mode
    // GDTF-download van een lamp waarvan RigView zelf een exact profiel in Mijn bibliotheek heeft: niet dubbel tonen
    // (tenzij hij in dit ontwerp gebruikt wordt). Bv. Ayra ERO 150BSW: GDTF wijkt af van handleiding en Hog.
    const exactMine = new Set([...state.types.values()].filter((t) => t.library && t.exact && t.source === 'rigview')
      .map((t) => `${canonMan(t.manufacturer)}|${squash(String(t.name).split(' · ')[0].replace(/\s*\(mk\s*ii\)/i, 'mkii'))}`));
    const usedTypes = new Set(fixtures().map((o) => o.typeId));
    for (const t of state.types.values()) {
      if (t.library && t.source === 'gdtf' && !usedTypes.has(t.id)
        && exactMine.has(`${canonMan(t.manufacturer)}|${squash(String(t.name).split(' · ')[0])}`)) continue;
      const man = t.builtin ? 'Generiek' : (t.manufacturer || 'Eigen');
      const [base, modeName] = String(t.name).split(' · ');
      const key = `${man}|${t.builtin ? t.id : base}`;
      if (!typeModels.has(key)) typeModels.set(key, { key: `t:${key}`, man, name: t.builtin ? t.name : base, kind: t.kind, src: t.builtin ? 'gen' : (t.library ? 'mine' : 'doc'), modes: [] });
      typeModels.get(key).modes.push({ name: t.builtin ? `${t.channels.length} kanalen` : (modeName || `${t.channels.length} kanalen`), ch: t.channels.length, item: { kind: 'fixture', typeId: t.id }, typeId: t.id });
    }
    models.push(...typeModels.values());
    // ingebouwde bibliotheek: modes die al in Mijn bibliotheek staan, wijzen meteen naar dat type
    const cat = fixtureCatalog();
    if (cat) for (const f of cat.fixtures) {
      const p = f.physical || {};
      models.push({ key: `c:${f.id}`, man: f.manufacturer, name: f.name, kind: f.kind, src: 'cat', phys: p, catId: f.id,
        modes: f.modes.map((m) => ({ name: m.name, ch: m.channels.length, item: { kind: 'catalog', id: f.id, mode: m.name } })) });
    }
    // GDTF Share (alleen als ingelogd en de lijst geladen is)
    let gs = gsIndex();
    // Ayra, Prolights en Elation: alleen de nieuwste revisie van elk GDTF-profiel tonen (officieel van de fabrikant/Share)
    if (gs) {
      const newest = new Map();
      for (const f of gs) {
        if (!TRUSTED.has(canonMan(f.manufacturer))) continue;
        const k = `${canonMan(f.manufacturer)}|${squash(f.fixture)}`;
        if (!newest.has(k) || (f.date || 0) > (newest.get(k).date || 0)) newest.set(k, f);
      }
      gs = gs.filter((f) => !TRUSTED.has(canonMan(f.manufacturer)) || newest.get(`${canonMan(f.manufacturer)}|${squash(f.fixture)}`) === f);
    }
    const official = new Set(OFFICIAL_LIST.models); // merk|model waarvoor een officieel GDTF-profiel bestaat (ook offline)
    if (gs) for (const f of gs) if (TRUSTED.has(canonMan(f.manufacturer))) official.add(`${canonMan(f.manufacturer)}|${squash(f.fixture)}`);
    // geschatte (≈) RigView-profielen verbergen als er een officieel GDTF-profiel van hetzelfde model is
    // omgekeerd: heeft RigView een exacte versie (handleiding + Hog), dan het afwijkende GDTF-profiel niet tonen
    const exactCat = new Set();
    for (const m of models) if (m.src === 'cat' && TRUSTED.has(canonMan(m.man)) && fixtureCatalog()?.byId.get(m.catId)?.modes.some((md) => md.exact)) exactCat.add(`${canonMan(m.man)}|${squash(m.name)}`);
    if (gs && exactCat.size) gs = gs.filter((f) => !exactCat.has(`${canonMan(f.manufacturer)}|${squash(f.fixture)}`));
    for (let i = models.length - 1; i >= 0; i--) {
      const m = models[i];
      if (m.src !== 'cat' || !TRUSTED.has(canonMan(m.man))) continue;
      const guessed = m.modes.length && m.modes.every((md) => /≈/.test(md.name));
      if (guessed && official.has(`${canonMan(m.man)}|${squash(m.name)}`)) models.splice(i, 1);
    }
    if (gs) for (const f of gs) {
      models.push({ key: `g:${f.rid}`, man: f.manufacturer, name: f.fixture, kind: guessKind(f.fixture), src: TRUSTED.has(canonMan(f.manufacturer)) ? 'official' : 'gdtf',
        modes: (f.modes?.length ? f.modes : [{ name: 'Standaard' }]).map((m) => ({ name: m.name || m, ch: m.dmxfootprint || null, item: { kind: 'gdtfshare', rid: f.rid, fixture: f.fixture, manufacturer: f.manufacturer, mode: m.name || m } })) });
    }
    return models;
  }
  function guessKind(n) {
    n = n.toLowerCase();
    if (/wash|aura|bee|zoom/.test(n)) return 'moving-wash';
    if (/beam|sharpy|pointe/.test(n)) return 'moving-beam';
    if (/spot|profile|bmfl|hybrid|forte|esprite/.test(n)) return 'moving-spot';
    if (/par/.test(n)) return 'led-par';
    if (/bar|batten|strip/.test(n)) return 'led-bar';
    if (/blind|molefay/.test(n)) return 'blinder';
    if (/strob|atomic/.test(n)) return 'strobe';
    return 'moving-spot';
  }

  let cache = { v: -1, models: [] };
  let dataVersion = 0;
  const models = () => { if (cache.v !== dataVersion) cache = { v: dataVersion, models: buildModels() }; return cache.models; };
  const bump = () => { dataVersion++; };

  // ---------- rijen ----------
  function dragItem(el, item) {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-rigview', JSON.stringify(item)); e.dataTransfer.effectAllowed = 'copy'; });
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      // shift + dubbelklik (of een truss geselecteerd): aantal kiezen en mooi verdeeld ophangen
      const rigSel = state.selection.some((id) => { const o = state.doc.objects.find((x) => x.id === id); return o && (o.type === 'truss' || o.type === 'pipe'); });
      if (e.shiftKey || rigSel) import('../app/actions/hangMany.js').then((x) => x.hangDialog({ item }));
      else actions.addItem(item);
    });
  }

  function itemMenu(e, m, md) {
    e.preventDefault();
    const item = (md || m.modes[0]).item;
    const tId = md?.typeId || (m.modes.length === 1 ? m.modes[0].typeId : null);
    const rigSel = state.selection.map((id) => state.doc.objects.find((o) => o.id === id)).find((o) => o && (o.type === 'truss' || o.type === 'pipe'));
    contextMenu(e.clientX, e.clientY, [
      { label: 'Toevoegen aan ontwerp', key: 'dubbelklik', onClick: () => actions.addItem(item) },
      { label: 'Meerdere op een truss hangen…', key: '⇧ dubbelklik', onClick: () => import('../app/actions/hangMany.js').then((x) => x.hangDialog({ item })) },
      rigSel ? { label: `Ophangen aan ${rigSel.name || 'truss'}`, onClick: () => actions.addItem(item) } : null,
      m.src === 'cat' ? { label: 'In Mijn bibliotheek zetten (alle modes)', onClick: async () => { const { importCatalog } = await import('../app/actions/importCatalog.js'); await importCatalog(m.catId); } } : null,
      (m.src === 'gdtf' || m.src === 'official') ? { label: 'Downloaden naar Mijn bibliotheek', onClick: async () => { const { importGdtfShare } = await import('../app/actions/importGdtfShare.js'); try { await importGdtfShare(item); } catch (er) { toast(`Downloaden mislukt: ${er.message}`); } } } : null,
      m.src === 'cat' ? { label: 'Specificaties bekijken…', onClick: () => actions.fixtureBrowser('catalog', m.catId) } : null,
      '-',
      { label: 'In ontwerp selecteren', disabled: !state.doc.objects.some((o) => o.type === 'fixture' && m.modes.some((x) => x.typeId === o.typeId || getType(o.typeId)?.catalog?.id === m.catId)),
        onClick: () => select(state.doc.objects.filter((o) => o.type === 'fixture' && (m.modes.some((x) => x.typeId === o.typeId) || getType(o.typeId)?.catalog?.id === m.catId)).map((o) => o.id)) },
      tId && m.src !== 'gen' ? { label: 'Bewerken in fixture-editor…', onClick: () => actions.fixtureEditor(tId) } : { label: 'Kopie maken in fixture-editor…', onClick: () => actions.fixtureEditor(tId || undefined) },
      m.src === 'mine' ? { label: 'Uit Mijn bibliotheek verwijderen', danger: true, onClick: () => {
        m.modes.forEach((x) => x.typeId && removeFromLibrary(x.typeId));
        rebuildTypes(); emit('doc', { reason: 'types' }); emit('library'); toast(`${m.name} verwijderd uit Mijn bibliotheek`);
      } } : null,
    ].filter(Boolean), { title: `${m.man} · ${m.name}` });
  }

  const SRC_TAG = { mine: null, doc: 'ontwerp', gen: null, cat: null, gdtf: 'GDTF', official: 'GDTF officieel' };
  function modelRow(m, depth) {
    const multi = m.modes.length > 1;
    const isOpen = open.has(m.key);
    const p = m.phys || {};
    const spec = [p.power ? `${p.power} W` : null, p.weight ? `${p.weight} kg` : null].filter(Boolean).join(' · ');
    const row = h('div', { class: `lib-row model ${m.src}`, style: { paddingLeft: `${8 + depth * 14}px` }, title: `${m.man} ${m.name}\n${KINDS[m.kind] || ''}${spec ? ' · ' + spec : ''}\nSleep naar 3D · dubbelklik = toevoegen · rechtsklik = menu` },
      h('span', { class: 'tw' }, multi ? (isOpen ? '▾' : '▸') : ''),
      h('span', { class: `kd k-${m.kind}` }),
      h('span', { class: 'nm' }, m.name),
      SRC_TAG[m.src] ? h('span', { class: `tag ${m.src}` }, SRC_TAG[m.src]) : (m.src === 'cat' && m.modes.every((md) => /≈/.test(md.name)) ? h('span', { class: 'tag guess', title: 'Kanaalindeling geschat (geen handleiding/GDTF gevonden). Controleer met de Hog of gebruik GDTF officieel.' }, 'geschat') : null),
      h('span', { class: 'meta' }, multi ? `${m.modes.length} modes` : (m.modes[0].ch ? `${m.modes[0].ch} k` : '')));
    row.addEventListener('click', () => { if (multi) { isOpen ? open.delete(m.key) : open.add(m.key); draw(); } });
    row.addEventListener('contextmenu', (e) => itemMenu(e, m));
    dragItem(row, m.modes[0].item);
    const out = [row];
    if (multi && isOpen) for (const md of m.modes) {
      const r = h('div', { class: 'lib-row mode', style: { paddingLeft: `${30 + depth * 14}px` } },
        h('span', { class: 'nm' }, md.name), h('span', { class: 'meta' }, md.ch ? `${md.ch} k` : ''));
      dragItem(r, md.item);
      r.addEventListener('contextmenu', (e) => itemMenu(e, m, md));
      out.push(r);
    }
    return out;
  }

  function brandRow(name, list, key, extraClass = '') {
    const isOpen = open.has(key);
    const r = h('div', { class: `lib-row brand ${extraClass}` },
      h('span', { class: 'tw' }, isOpen ? '▾' : '▸'), h('span', { class: 'nm' }, name), h('span', { class: 'meta' }, list.length));
    r.addEventListener('click', () => { isOpen ? open.delete(key) : open.add(key); draw(); });
    return r;
  }

  // ---------- tekenen ----------
  function drawFixtures() {
    const all = models();
    const words = norm(query).split(' ').filter(Boolean);
    const match = (m) => kindMatch(m.kind, kindF) && (!words.length || words.every((w) => norm(`${m.man} ${canonMan(m.man)} ${m.name}`).includes(w)));
    const list = all.filter(match);

    // Mijn bibliotheek + in dit ontwerp (snelle toegang)
    const mine = list.filter((m) => m.src === 'mine' || m.src === 'doc').sort((a, b) => az(`${a.man} ${a.name}`, `${b.man} ${b.name}`));
    if (mine.length) {
      body.append(brandRow('★ Mijn bibliotheek', mine, '__mine', 'mine'));
      if (open.has('__mine') || words.length) mine.forEach((m) => body.append(...modelRow({ ...m, name: `${m.man} ${m.name}`.replace(/^Eigen /, '') }, 1)));
    }

    // Merken A–Z (Generiek bovenaan)
    const byMan = new Map();
    for (const m of list) {
      if (m.src === 'mine' || m.src === 'doc') continue;
      const k = canonMan(m.man || 'Onbekend');
      if (!byMan.has(k)) byMan.set(k, []);
      byMan.get(k).push(m);
    }
    // zelfde naam met andere hoofdletters samenvoegen
    for (const k of [...byMan.keys()]) {
      const twin = [...byMan.keys()].find((o) => o !== k && o.toLowerCase() === k.toLowerCase());
      if (twin && byMan.has(k) && byMan.has(twin)) { const keep = byMan.get(k).length >= byMan.get(twin).length ? k : twin, drop = keep === k ? twin : k; byMan.get(keep).push(...byMan.get(drop)); byMan.delete(drop); }
    }
    const mans = [...byMan.keys()].sort((a, b) => (a === 'Generiek' ? -1 : b === 'Generiek' ? 1 : az(a, b)));
    const autoOpen = words.length > 0 && list.length <= 400;
    let shown = 0;
    let letter = '';
    for (const man of mans) {
      const ms = byMan.get(man).sort((a, b) => az(a.name, b.name) || (a.src === 'gdtf' || a.src === 'official') - (b.src === 'gdtf' || b.src === 'official'));
      const L = man === 'Generiek' ? '' : man[0].toUpperCase().replace(/[^A-Z]/, '#');
      if (!words.length && L && L !== letter) { letter = L; body.append(h('div', { class: 'lib-letter', 'data-letter': L }, L)); }
      body.append(brandRow(man, ms, `m:${man}`, man === 'Generiek' ? 'generic' : ''));
      if (open.has(`m:${man}`) || autoOpen) {
        for (const m of ms) { body.append(...modelRow(m, 1)); if (++shown > 1500) break; }
      }
    }
    if (!list.length) body.append(h('div', { class: 'empty' }, h('b', {}, 'Niets gevonden'), 'Probeer een kortere zoekterm, of zoek online in GDTF Share.'));
    if (words.length && list.length > 400) body.append(h('div', { class: 'hint pad' }, `${list.length} treffers — klap een merk open of zoek specifieker.`));

    // status van bronnen (klein, onderaan)
    const st = gsIndexState();
    const cat = fixtureCatalog();
    const foot = h('div', { class: 'lib-foot' },
      cat ? `${cat.count.toLocaleString('nl-NL')} fixtures ingebouwd` : 'Bibliotheek laden…',
      st.state === 'ready' ? ` · ${st.count.toLocaleString('nl-NL')} uit GDTF Share` : '',
      st.state === 'login' ? h('div', { class: 'lib-login' }, h('span', {}, 'Log in bij GDTF Share voor duizenden extra fixtures en echte 3D-modellen.'), h('button', { class: 'btn sm primary', onclick: () => import('./account.js').then((m) => m.openLogin()) }, 'Inloggen')) : '',
      st.state === 'loading' ? ' · GDTF Share laden…' : '');
    body.append(foot);
  }

  function drawObjects() {
    const q = norm(query);
    for (const [g, types] of OBJ_GROUPS) {
      const objs = OBJECT_CATALOG.filter((o) => types.includes(o.type) && (!o.group || o.group === g) && (!q || norm(o.name).includes(q)));
      if (!objs.length) continue;
      body.append(h('div', { class: 'lib-group' }, g));
      for (const o of objs) {
        const d = o.defaults;
        const hint = (o.type === 'truss' || o.type === 'pipe') ? `${d.length} m` : o.size ? `${o.size[0].toFixed(2)}×${o.size[1].toFixed(2)} m` : d.width && d.depth ? `${d.width}×${d.depth} m` : d.width && d.height ? `${d.width}×${d.height} m` : d.height ? `${d.height} m` : '';
        const item = { kind: 'object', type: o.type, style: o.defaults.style };
        const r = h('div', { class: 'lib-row obj', title: 'Sleep naar 3D · dubbelklik = toevoegen' },
          h('span', { class: 'ic' }, icon(o.icon)), h('span', { class: 'nm' }, o.name), h('span', { class: 'meta' }, hint));
        dragItem(r, item);
        r.addEventListener('contextmenu', (e) => { e.preventDefault(); contextMenu(e.clientX, e.clientY, [{ label: 'Toevoegen aan ontwerp', onClick: () => actions.addItem(item) }], { title: o.name }); });
        body.append(r);
      }
    }
    body.append(h('div', { class: 'hint pad' }, 'Tip: sleep een fixture op een truss of trekstang, dan hangt hij er direct aan.'));
  }

  function draw() {
    if (!body) return;
    const st = body.scrollTop;
    clear(body);
    if (mode === 'fixtures') {
      if (!fixtureCatalog()) loadFixtureCatalog().then(() => { bump(); renderPanel('lib'); }).catch(() => {});
      if (gsIndexState().state === 'idle') loadGsIndex();
      drawFixtures();
    } else drawObjects();
    body.scrollTop = st;
  }

  function render(el) {
    clear(el);
    el.classList.add('lib-panel');
    const segB = (k, t) => h('button', { class: `tb ${mode === k ? 'on' : ''}`, onclick: () => { mode = k; renderPanel('lib'); } }, t);
    searchInp = h('input', { placeholder: mode === 'fixtures' ? 'Zoek merk of model…' : 'Zoek object…', value: query });
    searchInp.addEventListener('input', () => { query = searchInp.value; draw(); });
    searchInp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { query = ''; searchInp.value = ''; draw(); } });
    const kindSel = h('select', { class: 'kind-f', title: 'Soort', onchange: (e) => { kindF = e.target.value; draw(); } },
      ...KIND_FILTERS.map(([v, t]) => h('option', { value: v, selected: v === kindF }, t)));
    body = h('div', { class: 'lib-body' });
    el.append(
      h('div', { class: 'lib-top' },
        h('div', { class: 'seg' }, segB('fixtures', 'Fixtures'), segB('objects', 'Objecten')),
        h('span', { style: { flex: 1 } }),
        mode === 'fixtures' ? h('button', { class: 'icon-btn', title: 'Online zoeken (GDTF Share / Open Fixture Library)', onclick: () => actions.fixtureBrowser() }, icon('search')) : null,
        mode === 'fixtures' ? h('button', { class: 'icon-btn', title: 'Een .gdtf-bestand importeren', onclick: () => actions.importGdtf() }, icon('open')) : null,
        mode === 'fixtures' ? h('button', { class: 'icon-btn', title: 'Fixture-editor (eigen fixture maken)', onclick: () => actions.fixtureEditor() }, icon('edit')) : null),
      h('div', { class: 'lib-search' }, h('div', { class: 'search' }, icon('search'), searchInp), mode === 'fixtures' ? kindSel : null),
      body);
    draw();
  }

  registerPanel('lib', { title: () => 'Bibliotheek', render });
  const soon = (() => { let p = false; return () => { if (p) return; p = true; requestAnimationFrame(() => { p = false; bump(); if (document.activeElement !== searchInp) renderPanel('lib'); else draw(); }); }; })();
  on('library', soon);
  on('doc', ({ reason } = {}) => { if (reason === 'types' || reason === 'load') soon(); });
  on('focus-library-search', () => setTimeout(() => searchInp?.focus(), 30));
  on('library-query', (q) => { mode = 'fixtures'; query = q; renderPanel('lib'); setTimeout(() => searchInp?.focus(), 30); });
}
