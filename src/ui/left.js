import { h, icon, clear, contextMenu } from './dom.js';
import { state, on, select, getObj, updateObject, getType } from '../core/store.js';
import { OBJECT_CATALOG, KINDS } from '../core/library.js';
import { loadFixtureCatalog, fixtureCatalog } from '../io/catalog.js';
import { gsIndex, gsIndexState, loadGsIndex } from '../core/gdtfShareIndex.js';

export function initLeft(el, actions) {
  let tab = 'lib';
  let query = '';
  const collapsed = new Set();

  const tabs = h('div', { class: 'tabs' });
  const pane = h('div', { class: 'pane' });
  el.append(tabs, pane);

  const renderTabs = () => {
    clear(tabs).append(
      h('button', { class: `tab ${tab === 'lib' ? 'on' : ''}`, onclick: () => { tab = 'lib'; render(); } }, 'Bibliotheek'),
      h('button', { class: `tab ${tab === 'scene' ? 'on' : ''}`, onclick: () => { tab = 'scene'; render(); } }, `Scène (${state.doc.objects.length})`),
    );
  };

  const searchBox = () => {
    const inp = h('input', { placeholder: tab === 'lib' ? 'Zoek fixture of object…' : 'Zoek in scène… (naam of nummer)', value: query });
    inp.addEventListener('input', () => { query = inp.value.toLowerCase(); renderBody(); });
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    return h('div', { class: 'search' }, icon('search'), inp);
  };

  const body = h('div');

  function libItem(item, title, sub, iconName, thumb) {
    const it = h('div', { class: 'lib-item', draggable: 'true', title: 'Sleep naar de 3D-weergave of klik op +' },
      h('div', { class: 'ic' }, thumb ? h('img', { src: thumb, alt: '', style: { width: '26px', height: '26px', objectFit: 'contain' } }) : icon(iconName)),
      h('div', { class: 'meta' }, h('b', {}, title), h('span', {}, sub)),
      h('button', { class: 'icon-btn add', title: 'Toevoegen', onclick: (e) => { e.stopPropagation(); actions.addItem(item); } }, icon('plus')));
    it.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-rigview', JSON.stringify(item));
      e.dataTransfer.effectAllowed = 'copy';
    });
    it.addEventListener('dblclick', () => actions.addItem(item));
    return it;
  }

  function renderLib() {
    const q = query;
    const types = [...state.types.values()].filter((t) => !q || `${t.name} ${t.manufacturer} ${KINDS[t.kind]}`.toLowerCase().includes(q));
    const lib = types.filter((t) => t.library);
    const own = types.filter((t) => !t.builtin && !t.library);
    const builtin = types.filter((t) => t.builtin);
    body.append(h('div', { class: 'group-h' }, 'Fixtures'),
      h('div', { class: 'btns', style: { padding: '0 10px 6px' } },
        h('button', { class: 'btn sm primary', title: 'Fixtures zoeken in Open Fixture Library en GDTF Share', onclick: () => actions.fixtureBrowser() }, icon('search'), 'Zoeken'),
        h('button', { class: 'btn sm', title: 'Een .gdtf-bestand van je Mac importeren', onclick: () => actions.importGdtf() }, 'Bestand'),
        h('button', { class: 'btn sm', onclick: () => actions.fixtureEditor() }, icon('edit'), 'Editor')));
    const item = (t, sub) => libItem({ kind: 'fixture', typeId: t.id }, t.name, sub, t.kind, t.thumb);
    if (lib.length) {
      body.append(h('div', { class: 'group-h', style: { paddingTop: '4px' } }, `Mijn bibliotheek (${lib.length})`));
      lib.forEach((t) => body.append(item(t, `${t.manufacturer || 'Eigen'} · ${t.channels.length} kan.${t.source === 'gdtf' ? ' · GDTF' : ''}`)));
    }
    if (own.length) {
      body.append(h('div', { class: 'group-h', style: { paddingTop: '4px' } }, 'In dit ontwerp'));
      own.forEach((t) => body.append(item(t, `${t.manufacturer || 'Eigen'} · ${t.channels.length} kan.`)));
    }
    if (lib.length || own.length) body.append(h('div', { class: 'group-h', style: { paddingTop: '4px' } }, 'Generiek'));
    builtin.forEach((t) => body.append(item(t, `${KINDS[t.kind]} · ${t.channels.length} kan.`)));
    renderCatalog();
    const objs = OBJECT_CATALOG.filter((o) => !q || o.name.toLowerCase().includes(q));
    if (objs.length) body.append(h('div', { class: 'group-h' }, 'Constructie & decor'));
    objs.forEach((o) => body.append(libItem({ kind: 'object', type: o.type, style: o.defaults.style }, o.name, objHint(o), o.icon)));
    body.append(h('div', { class: 'hint', style: { padding: '12px 14px 16px' } },
      'Tip: sleep een fixture op een truss of trekstang en hij hangt er direct aan. Met “Zoeken” haal je fixtures uit Open Fixture Library of GDTF Share, direct in de app.'));
  }

  // Alle fixtures uit de Open Fixture Library (zit in de app): zichtbaar zodra je zoekt
  // Hele GDTF Share-bibliotheek (officieel, duizenden fixtures) – na één keer inloggen
  function renderGdtfShare(words, norm) {
    const st = gsIndexState();
    if (st.state === 'unavailable') return;
    if (st.state === 'idle') { loadGsIndex(); return; }
    const items = gsIndex();
    body.append(h('div', { class: 'group-h' }, `GDTF Share${items ? ` (${items.length})` : ''}`));
    if (st.state === 'login') {
      body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Log één keer in om de complete officiële bibliotheek hier te zien. ',
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); actions.fixtureBrowser('gdtf'); } }, 'Inloggen')));
      return;
    }
    if (st.state === 'loading') { body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Lijst laden… (eerste keer kan even duren)')); return; }
    if (st.state === 'error') {
      body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px', color: 'var(--bad)' } }, `Niet gelukt: ${st.error} `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); loadGsIndex(true); } }, 'Opnieuw')));
      return;
    }
    if (!words.length) { body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Typ bovenin een merk of naam om te zoeken.')); return; }
    const res = items.filter((f) => words.every((w) => norm(`${f.manufacturer} ${f.fixture}`).includes(norm(w))));
    if (!res.length) { body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Niets gevonden.')); return; }
    res.slice(0, 40).forEach((f) => body.append(libItem({ kind: 'gdtfshare', rid: f.rid, fixture: f.fixture, manufacturer: f.manufacturer }, f.fixture, `${f.manufacturer} · ${(f.modes || []).length} modes · GDTF`, 'moving-spot')));
    if (res.length > 40) body.append(h('div', { class: 'hint', style: { padding: '4px 14px' } }, `+${res.length - 40} meer — verfijn je zoekopdracht`));
  }

  // De ingebouwde bibliotheek (± 2200 fixtures): zichtbaar zodra je zoekt
  function renderCatalog() {
    const cat = fixtureCatalog();
    const words = query.split(/\s+/).filter(Boolean);
    const norm = (t) => String(t).toLowerCase().replace(/[-_]/g, ' ').replace(/[^a-z0-9 ]/g, '');
    if (!cat) {
      loadFixtureCatalog().then(() => renderBody()).catch(() => {});
      body.append(h('div', { class: 'group-h' }, 'Fixturebibliotheek'), h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Laden…'));
      return;
    }
    renderGdtfShare(words, norm);
    body.append(h('div', { class: 'group-h' }, `Fixturebibliotheek (${cat.count})`));
    if (!words.length) {
      body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Typ bovenin een merk of naam (bv. “robe”, “ayra”, “shehds”, “beam 230”) om ze hier te zien, of open ',
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); actions.fixtureBrowser(); } }, 'Zoeken'), ' om per merk te bladeren.'));
      return;
    }
    const res = cat.fixtures.filter((f) => { const t = norm(`${f.manufacturer} ${f.name} ${f.category}`); return words.every((w) => t.includes(norm(w))); });
    if (!res.length) { body.append(h('div', { class: 'hint', style: { padding: '0 14px 8px' } }, 'Niets gevonden.')); return; }
    res.slice(0, 50).forEach((f) => {
      const p = f.physical || {};
      const spec = [p.power ? `${p.power} W` : null, p.weight ? `${p.weight} kg` : null].filter(Boolean).join(' · ');
      body.append(libItem({ kind: 'catalog', id: f.id }, f.name, `${f.manufacturer}${spec ? ' · ' + spec : ''} · ${f.modes.length} mode${f.modes.length === 1 ? '' : 's'}`, f.kind));
    });
    if (res.length > 50) body.append(h('div', { class: 'hint', style: { padding: '4px 14px' } }, `+${res.length - 50} meer — verfijn je zoekopdracht`));
  }

  function objHint(o) {
    const d = o.defaults;
    if (o.type === 'truss' || o.type === 'pipe') return `${d.length} m`;
    if (d.width && d.depth) return `${d.width} × ${d.depth} m`;
    if (d.width && d.height) return `${d.width} × ${d.height} m`;
    if (d.height) return `${d.height} m`;
    return '';
  }

  function objLabel(o) {
    if (o.type === 'fixture') return o.name || getType(o.typeId).name;
    return o.name || o.type;
  }

  function renderScene() {
    const objs = state.doc.objects;
    const sel = new Set(state.selection);
    const kids = new Map();
    objs.forEach((o) => { const k = o.parent || '_root'; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(o); });
    const match = (o) => !query || `${objLabel(o)} ${o.fid ?? ''}`.toLowerCase().includes(query);
    const hasMatch = (o) => match(o) || (kids.get(o.id) || []).some(hasMatch);
    const ordered = (list) => list.slice().sort((a, b) => {
      const af = a.type === 'fixture', bf = b.type === 'fixture';
      if (af && bf) return (a.fid || 0) - (b.fid || 0);
      if (af !== bf) return af ? 1 : -1;
      return 0;
    });

    const line = (o, depth) => {
      const ch = kids.get(o.id) || [];
      const open = !collapsed.has(o.id) || !!query;
      const row = h('div', { class: `tree-item ${sel.has(o.id) ? 'sel' : ''}`, style: { paddingLeft: 8 + depth * 14 + 'px' } },
        h('span', { class: 'tw', onclick: (e) => { e.stopPropagation(); collapsed.has(o.id) ? collapsed.delete(o.id) : collapsed.add(o.id); renderBody(); } }, ch.length ? (open ? '▾' : '▸') : ''),
        o.type === 'fixture' ? h('span', { class: 'fid' }, o.fid ?? '') : icon(o.type === 'truss' ? 'truss' : o.type, 'sm'),
        h('span', { class: 'nm', style: { opacity: o.hidden ? 0.45 : 1 } }, objLabel(o)),
        o.type === 'fixture' ? h('span', { class: 'badge' }, o.universe && o.address ? `${o.universe}.${o.address}` : '—') : (ch.length ? h('span', { class: 'badge' }, ch.length) : null),
        h('span', { class: 'act' },
          h('button', { class: `icon-btn ${o.locked ? 'on' : ''}`, title: o.locked ? 'Ontgrendelen' : 'Vergrendelen', onclick: (e) => { e.stopPropagation(); updateObject(o.id, { locked: !o.locked }, { label: 'Vergrendeling' }); } }, icon(o.locked ? 'lock' : 'unlock')),
          h('button', { class: `icon-btn ${o.hidden ? 'on' : ''}`, title: o.hidden ? 'Tonen' : 'Verbergen', onclick: (e) => { e.stopPropagation(); updateObject(o.id, { hidden: !o.hidden }, { label: 'Zichtbaarheid' }); } }, icon(o.hidden ? 'eyeoff' : 'eye'))));
      row.querySelectorAll('.svgi.sm svg').forEach((s) => { s.style.width = '14px'; s.style.height = '14px'; s.style.stroke = 'var(--text-3)'; s.style.fill = 'none'; s.style.strokeWidth = 1.6; });
      row.addEventListener('click', (e) => select(o.id, { toggle: e.shiftKey || e.metaKey || e.ctrlKey }));
      row.addEventListener('dblclick', () => actions.frame([o.id]));
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!sel.has(o.id)) select(o.id);
        actions.contextMenu(e.clientX, e.clientY);
      });
      body.append(row);
      if (open) ordered(ch).filter(hasMatch).forEach((c) => line(c, depth + 1));
    };
    ordered(kids.get('_root') || []).filter(hasMatch).forEach((o) => line(o, 0));
    if (!objs.length) body.append(h('div', { class: 'empty' }, h('b', {}, 'Lege scène'), 'Sleep iets uit de bibliotheek naar de 3D-weergave.'));
    body.append(h('div', { style: { height: '20px' } }));
  }

  function renderBody() {
    clear(body);
    if (tab === 'lib') renderLib(); else renderScene();
  }

  function render() {
    renderTabs();
    clear(pane).append(searchBox(), body);
    renderBody();
  }

  let pend = false;
  const soon = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; renderTabs(); renderBody(); }); };
  ['doc', 'selection', 'object', 'changed', 'library'].forEach((e) => on(e, soon));
  on('show-scene', () => { tab = 'scene'; render(); });
  render();
}
