// Fixture-editor: eigen fixturetypes maken en aanpassen (bijv. voor uKing of andere merken).
import { DEFAULT_TIME } from '../core/motion.js';
import { h, clear, modal, numInput, toast, icon } from './dom.js';
import { state, rebuildTypes, commit, emit, newId, fixtures, embedUsedTypes } from '../core/store.js';
import { ATTRS, KINDS, BUILTIN_TYPES } from '../core/library.js';
import { loadLibrary, saveLibrary } from '../core/userLibrary.js';
import { pickGdtf } from '../app/actions/importGdtf.js';

function guessAttr(name, prev) {
  const n = name.toLowerCase();
  if (/fine|fijn|lsb/.test(n)) {
    if (/pan/.test(n)) return 'panFine';
    if (/tilt/.test(n)) return 'tiltFine';
    if (/dim|intens/.test(n)) return 'intensityFine';
    return { pan: 'panFine', tilt: 'tiltFine', intensity: 'intensityFine' }[prev] || 'none';
  }
  const table = [
    [/^pan|\bpan\b/, 'pan'], [/tilt/, 'tilt'], [/dimmer|intens|master/, 'intensity'], [/shutter|strobe|sluiter/, 'shutter'],
    [/^r$|red|rood/, 'red'], [/^g$|green|groen/, 'green'], [/^b$|blue|blauw/, 'blue'], [/^w$|white|wit/, 'white'],
    [/amber/, 'amber'], [/lime/, 'lime'], [/\buv\b/, 'uv'], [/cyan|cyaan/, 'cyan'], [/magenta/, 'magenta'], [/yellow|geel/, 'yellow'],
    [/cto|ctc|color temp|kleurtemp/, 'ctc'], [/colou?r|kleur/, 'colorWheel'], [/zoom/, 'zoom'], [/focus/, 'focus'], [/iris/, 'iris'],
    [/gobo.*rot|rot.*gobo/, 'goboRot'], [/gobo/, 'gobo'], [/prism/, 'prism'], [/frost/, 'frost'],
    [/speed|snelheid|p\/t speed|vector/, 'speed'], [/reset|control|func|functie/, 'control'], [/macro|mode|auto|sound|program/, 'macro'],
  ];
  for (const [re, a] of table) if (re.test(n)) return a;
  return 'none';
}

export function openFixtureEditor(startId) {
  // where: 'doc' = alleen in dit ontwerp, 'lib' = Mijn bibliotheek (alle ontwerpen op deze Mac)
  let types = [
    ...(state.doc.customTypes || []).filter((t) => !t.embedded).map((t) => ({ ...JSON.parse(JSON.stringify(t)), where: 'doc' })),
    ...loadLibrary().filter((t) => !(state.doc.customTypes || []).some((d) => d.id === t.id && !d.embedded)).map((t) => ({ ...JSON.parse(JSON.stringify(t)), where: 'lib' })),
  ];
  const deleted = new Set();
  let currentId = startId && types.find((t) => t.id === startId) ? startId : types[0]?.id || null;
  let viewBuiltin = startId && !types.find((t) => t.id === startId) ? startId : null;

  const listEl = h('div', { class: 'list' });
  const editEl = h('div', { class: 'edit' });
  const body = h('div', { class: 'fe' }, listEl, editEl);

  const fromBuiltin = (id) => {
    const b = BUILTIN_TYPES.find((t) => t.id === id) || BUILTIN_TYPES[0];
    const t = JSON.parse(JSON.stringify(b));
    t.id = newId('t'); t.name = `${b.name} (kopie)`; t.manufacturer = 'Eigen'; t.where = 'lib';
    types.push(t); currentId = t.id; viewBuiltin = null; render();
  };
  const blank = () => {
    const t = { where: 'lib', id: newId('t'), name: 'Nieuwe fixture', manufacturer: '', kind: 'moving-spot', beam: { min: 10, max: 30 }, lumens: 8000, pan: 540, tilt: 270, edge: 0.2,
      shutterMap: [[0, 9, 'open'], [10, 255, 'strobe']], channels: [{ attr: 'pan' }, { attr: 'panFine' }, { attr: 'tilt' }, { attr: 'tiltFine' }, { attr: 'intensity' }, { attr: 'shutter' }, { attr: 'red' }, { attr: 'green' }, { attr: 'blue' }, { attr: 'white' }] };
    types.push(t); currentId = t.id; viewBuiltin = null; render();
  };

  let listQuery = '';
  function renderList() {
    const az = (a, b) => `${a.manufacturer || ''} ${a.name}`.localeCompare(`${b.manufacturer || ''} ${b.name}`, 'nl', { sensitivity: 'base', numeric: true });
    const q = listQuery.toLowerCase();
    const hit = (t) => !q || `${t.manufacturer || ''} ${t.name}`.toLowerCase().includes(q);
    const row = (t) => h('div', { class: `tree-item ${t.id === currentId && !viewBuiltin ? 'sel' : ''}`, onclick: () => { currentId = t.id; viewBuiltin = null; render(); } },
      h('span', { class: 'nm' }, t.name), h('span', { class: 'badge' }, `${t.channels.length}k`));
    // per merk gegroepeerd, merken en modellen A–Z
    const grouped = (list) => {
      const out = [];
      let man = null;
      for (const t of list.filter(hit).sort(az)) {
        const m = t.manufacturer || 'Eigen';
        if (m !== man) { man = m; out.push(h('div', { class: 'fe-man' }, m)); }
        out.push(row(t));
      }
      return out;
    };
    const lib = types.filter((t) => t.where === 'lib'), doc = types.filter((t) => t.where === 'doc');
    const search = h('input', { class: 'inp', placeholder: 'Zoeken…', value: listQuery, style: { width: '100%', marginBottom: '8px' } });
    search.addEventListener('input', () => { listQuery = search.value; renderList(); const i = listEl.querySelector('input'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
    search.addEventListener('keydown', (e) => e.stopPropagation());
    const libRows = grouped(lib), docRows = grouped(doc);
    clear(listEl).append(
      h('div', { class: 'btns', style: { padding: '0 10px 10px 0' } },
        h('button', { class: 'btn sm primary', onclick: blank }, icon('plus'), 'Nieuw'),
        h('button', { class: 'btn sm', onclick: async () => { await pickGdtf(); types = types.filter((t) => t.where !== 'lib').concat(loadLibrary().filter((t) => !types.some((x) => x.id === t.id && x.where === 'doc')).map((t) => ({ ...t, where: 'lib' }))); render(); } }, 'GDTF importeren')),
      search,
      h('div', { class: 'group-h', style: { paddingLeft: '4px' } }, `Mijn bibliotheek (${lib.length})`),
      ...(libRows.length ? libRows : [h('div', { class: 'hint', style: { padding: '4px 8px' } }, q ? 'Niets gevonden.' : 'Nog leeg.')]),
      h('div', { class: 'group-h', style: { paddingLeft: '4px' } }, 'Alleen in dit ontwerp'),
      ...(docRows.length ? docRows : [h('div', { class: 'hint', style: { padding: '4px 8px' } }, 'Geen.')]),
      h('div', { class: 'group-h', style: { paddingLeft: '4px' } }, 'Generiek (alleen lezen)'),
      ...BUILTIN_TYPES.filter(hit).slice().sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true })).map((t) => h('div', { class: `tree-item ${viewBuiltin === t.id ? 'sel' : ''}`, onclick: () => { viewBuiltin = t.id; render(); } },
        h('span', { class: 'nm' }, t.name), h('span', { class: 'badge' }, `${t.channels.length}k`))));
  }

  function renderEdit() {
    clear(editEl);
    if (viewBuiltin) {
      const b = BUILTIN_TYPES.find((t) => t.id === viewBuiltin);
      editEl.append(h('div', { class: 'ph', style: { padding: '0 0 10px' } }, h('div', { class: 'kind' }, 'Generiek'), h('div', { class: 'title' }, b.name)),
        h('div', { class: 'hint' }, `${KINDS[b.kind]} · bundel ${b.beam.min}–${b.beam.max}° · ${b.channels.length} kanalen`),
        h('ol', { class: 'hint', style: { columns: 2 } }, ...b.channels.map((c) => h('li', {}, ATTRS[c.attr]))),
        h('button', { class: 'btn primary', onclick: () => fromBuiltin(b.id) }, icon('copy'), 'Kopiëren en aanpassen'));
      return;
    }
    const t = types.find((x) => x.id === currentId);
    if (!t) { editEl.append(h('div', { class: 'empty' }, h('b', {}, 'Maak je eigen fixture'), 'Klik op “Nieuw”, of kies een generieke fixture en kopieer die. Je eigen fixtures worden in het ontwerpbestand bewaard.')); return; }

    const txt = (key, ph) => { const i = h('input', { class: 'inp', value: t[key] || '', placeholder: ph }); i.addEventListener('input', () => { t[key] = i.value; if (key === 'name') renderList(); }); i.addEventListener('keydown', (e) => e.stopPropagation()); return i; };
    const num = (get, set, opts) => numInput({ value: get(), onChange: set, ...opts });
    const r = (label, ...c) => h('div', { class: 'row' }, h('label', {}, label), h('div', {}, ...c));

    const kindSel = h('select', { class: 'inp', onchange: (e) => { t.kind = e.target.value; } }, ...Object.entries(KINDS).map(([k, v]) => h('option', { value: k, selected: k === t.kind }, v)));

    const chList = h('div');
    const renderCh = () => {
      clear(chList).append(...t.channels.map((c, i) => h('div', { class: 'ch-row' },
        h('span', { class: 'n' }, i + 1),
        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', alignItems: 'center' } },
          h('select', { class: 'inp', onchange: (e) => { c.attr = e.target.value; } }, ...Object.entries(ATTRS).map(([k, v]) => h('option', { value: k, selected: k === c.attr }, v))),
          h('span', { class: 'hint', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: c.label || '' }, c.label || '')),
        h('div', { style: { display: 'flex' } },
          h('button', { class: 'icon-btn', title: 'Omhoog', disabled: i === 0, onclick: () => { swap(i, i - 1); } }, '↑'),
          h('button', { class: 'icon-btn', title: 'Omlaag', disabled: i === t.channels.length - 1, onclick: () => { swap(i, i + 1); } }, '↓'),
          h('button', { class: 'icon-btn', title: 'Verwijderen', onclick: () => { t.channels.splice(i, 1); renderCh(); } }, '×')))),
      swapBar(),
      h('div', { class: 'btns', style: { marginTop: '6px' } },
        h('button', { class: 'btn sm', onclick: () => { t.channels.push({ attr: 'none' }); renderCh(); } }, icon('plus'), 'Kanaal'),
        h('button', { class: 'btn sm', onclick: pasteDialog }, 'Plak kanaallijst uit handleiding…')));
    };
    // kanalen wisselen: "kanaal 1 ↔ kanaal 9"
    const swap = (a, b) => {
      if (a < 0 || b < 0 || a >= t.channels.length || b >= t.channels.length || a === b) return;
      [t.channels[a], t.channels[b]] = [t.channels[b], t.channels[a]];
      renderCh();
    };
    let swA = 1, swB = 2;
    const swapBar = () => h('div', { class: 'swap-bar' },
      h('span', {}, 'Wissel kanaal'),
      numInput({ value: swA, decimals: 0, step: 1, min: 1, max: t.channels.length, onChange: (v) => (swA = Math.round(v)) }),
      h('span', {}, 'met'),
      numInput({ value: swB, decimals: 0, step: 1, min: 1, max: t.channels.length, onChange: (v) => (swB = Math.round(v)) }),
      h('button', { class: 'btn sm primary', onclick: () => { swap(swA - 1, swB - 1); toast(`Kanaal ${swA} ↔ ${swB} gewisseld`); } }, 'Wisselen'));
    const pasteDialog = () => {
      const ta = h('textarea', { class: 'inp', style: { height: '220px', padding: '8px', fontFamily: 'var(--mono)' }, placeholder: '1 Pan\n2 Pan fine\n3 Tilt\n4 Tilt fine\n5 Dimmer\n6 Strobe\n7 Red\n…' });
      ta.addEventListener('keydown', (e) => e.stopPropagation());
      modal({ title: 'Kanaallijst plakken', body: h('div', {}, h('p', { class: 'hint' }, 'Eén kanaal per regel, zoals in de DMX-tabel van de handleiding. RigView raadt de functie; daarna kun je elk kanaal nog aanpassen.'), ta),
        actions: [{ label: 'Annuleren' }, { label: 'Overnemen', primary: true, onClick: () => {
          const lines = ta.value.split(/\n/).map((l) => l.replace(/^\s*(ch(annel)?|kanaal)?\s*\d+[\s.:)\-]*/i, '').trim()).filter(Boolean);
          let prev = null;
          t.channels = lines.map((l) => { const a = guessAttr(l, prev); if (a !== 'none' && !a.endsWith('Fine')) prev = a; return { attr: a, label: l }; });
          renderCh();
        } }] });
    };
    renderCh();

    const shut = h('div');
    const renderShut = () => {
      t.shutterMap = t.shutterMap || [[0, 255, 'open']];
      clear(shut).append(...t.shutterMap.map((m, i) => h('div', { style: { display: 'grid', gridTemplateColumns: '70px 70px 1fr 24px', gap: '6px', marginBottom: '4px' } },
        num(() => m[0], (v) => (m[0] = Math.round(v)), { decimals: 0, step: 1, min: 0, max: 255 }),
        num(() => m[1], (v) => (m[1] = Math.round(v)), { decimals: 0, step: 1, min: 0, max: 255 }),
        h('select', { class: 'inp', onchange: (e) => (m[2] = e.target.value) }, ...['open', 'closed', 'strobe'].map((k) => h('option', { value: k, selected: m[2] === k }, { open: 'Open', closed: 'Dicht', strobe: 'Strobe (langzaam→snel)' }[k]))),
        h('button', { class: 'icon-btn', onclick: () => { t.shutterMap.splice(i, 1); renderShut(); } }, '×'))),
      h('button', { class: 'btn sm', onclick: () => { t.shutterMap.push([0, 255, 'open']); renderShut(); } }, icon('plus'), 'Bereik'));
    };
    renderShut();

    const wheel = h('div');
    const renderWheel = () => {
      t.wheel = t.wheel || [];
      clear(wheel).append(...t.wheel.map((s, i) => h('div', { style: { display: 'grid', gridTemplateColumns: '70px 70px 40px 1fr 24px', gap: '6px', marginBottom: '4px' } },
        num(() => s.from, (v) => (s.from = Math.round(v)), { decimals: 0, step: 1, min: 0, max: 255 }),
        num(() => s.to, (v) => (s.to = Math.round(v)), { decimals: 0, step: 1, min: 0, max: 255 }),
        (() => { const c = h('input', { type: 'color', value: s.color }); c.addEventListener('change', () => (s.color = c.value)); return h('div', { class: 'color' }, c); })(),
        (() => { const i = h('input', { class: 'inp', value: s.name || '' }); i.addEventListener('input', () => (s.name = i.value)); i.addEventListener('keydown', (e) => e.stopPropagation()); return i; })(),
        h('button', { class: 'icon-btn', onclick: () => { t.wheel.splice(i, 1); renderWheel(); } }, '×'))),
      h('button', { class: 'btn sm', onclick: () => { const last = t.wheel[t.wheel.length - 1]; const f = last ? Math.min(255, last.to + 1) : 0; t.wheel.push({ from: f, to: Math.min(255, f + 9), color: '#ffffff', name: '' }); renderWheel(); } }, icon('plus'), 'Kleur'));
    };
    renderWheel();

    editEl.append(
      h('div', { class: 'sec', style: { paddingTop: 0 } }, h('h4', {}, 'Algemeen'),
        r('Naam', txt('name', 'bv. uKing ZQ02341')), r('Fabrikant', txt('manufacturer', 'bv. uKing')), r('Soort', kindSel),
        r('Bewaren in', h('div', { class: 'seg' },
          h('button', { class: `tb ${t.where === 'lib' ? 'on' : ''}`, onclick: () => { t.where = 'lib'; render(); } }, 'Mijn bibliotheek'),
          h('button', { class: `tb ${t.where === 'doc' ? 'on' : ''}`, onclick: () => { t.where = 'doc'; render(); } }, 'Alleen dit ontwerp'))),
        t.source === 'gdtf' ? h('div', { class: 'hint', style: { marginTop: '6px' } }, `Geïmporteerd uit GDTF: ${t.gdtf?.file || ''} · mode “${t.gdtf?.mode || ''}”`) : null),
      h('div', { class: 'sec' }, h('h4', {}, 'Licht'),
        r('Bundel min', num(() => t.beam.min, (v) => (t.beam.min = v), { unit: '°', min: 0.5, max: 120, step: 0.5, decimals: 1 })),
        r('Bundel max', num(() => t.beam.max, (v) => (t.beam.max = v), { unit: '°', min: 0.5, max: 120, step: 0.5, decimals: 1 })),
        r('Lichtstroom', num(() => t.lumens, (v) => (t.lumens = v), { unit: 'lm', min: 50, max: 100000, step: 50, decimals: 0 })),
        r('Randzachtheid', num(() => t.edge ?? 0.3, (v) => (t.edge = v), { min: 0, max: 1, step: 0.01, decimals: 2 })),
        r('Kleurtemp.', num(() => t.cct ?? 6500, (v) => (t.cct = v), { unit: 'K', min: 1800, max: 10000, step: 50, decimals: 0 })),
        r('Pan-bereik', num(() => t.pan ?? 540, (v) => (t.pan = v), { unit: '°', min: 0, max: 720, step: 1, decimals: 0 })),
        r('Tilt-bereik', num(() => t.tilt ?? 270, (v) => (t.tilt = v), { unit: '°', min: 0, max: 360, step: 1, decimals: 0 })),
        r('Pan hele slag', num(() => t.panTime ?? DEFAULT_TIME.pan, (v) => (t.panTime = v), { unit: 's', min: 0.4, max: 30, step: 0.1, decimals: 1 })),
        r('Tilt hele slag', num(() => t.tiltTime ?? DEFAULT_TIME.tilt, (v) => (t.tiltTime = v), { unit: 's', min: 0.4, max: 30, step: 0.1, decimals: 1 })),
        h('label', { class: 'check', style: { marginTop: '6px' } }, h('input', { type: 'checkbox', checked: !!t.zoomInvert, onchange: (e) => (t.zoomInvert = e.target.checked) }), 'Zoom omgekeerd (0 = breed)')),
      (() => {
        t.physical = t.physical || {};
        const P = t.physical;
        const pn = (label, key, unit, step, dec) => r(label, num(() => P[key] || 0, (v) => (P[key] = v || undefined), { unit, min: 0, max: 100000, step, decimals: dec }));
        return h('div', { class: 'sec' }, h('h4', {}, 'Afmetingen & vermogen'),
          pn('Breedte', 'width', 'mm', 1, 0), pn('Hoogte', 'height', 'mm', 1, 0), pn('Diepte', 'depth', 'mm', 1, 0),
          pn('Gewicht', 'weight', 'kg', 0.1, 1), pn('Vermogen', 'power', 'W', 1, 0),
          h('div', { class: 'hint' }, 'Met de afmetingen wordt de lamp op ware grootte getekend; gewicht en vermogen tellen mee in de belasting per truss.'));
      })(),
      h('div', { class: 'sec' }, h('h4', {}, `DMX-kanalen (${t.channels.length})`), chList),
      h('div', { class: 'sec' }, h('h4', {}, 'Shutter / strobe-kanaal'), h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Van – tot – functie'), shut),
      h('div', { class: 'sec' }, h('h4', {}, 'Kleurenwiel'), h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Alleen nodig als de fixture een kleurenwiel heeft.'), wheel),
      h('div', { class: 'btns', style: { padding: '10px 14px' } },
        h('button', { class: 'btn sm danger', onclick: () => {
          const used = fixtures().filter((f) => f.typeId === t.id).length;
          if (used) return toast(`Wordt nog gebruikt door ${used} fixture(s)`);
          deleted.add(t.id); types = types.filter((x) => x.id !== t.id); currentId = types[0]?.id || null; render();
        } }, icon('trash'), 'Verwijderen')));
  }

  function render() { renderList(); renderEdit(); }
  render();

  modal({
    title: 'Fixture-editor', wide: true, body,
    actions: [
      { label: 'Annuleren' },
      { label: 'Opslaan', primary: true, onClick: () => {
        const strip = ({ where, embedded, ...rest }) => rest;
        // zelf aangepast? dan nooit meer automatisch bijwerken vanuit de bibliotheek
        const orig = new Map(loadLibrary().map((t) => [t.id, JSON.stringify(t)]));
        types.forEach((t) => { if (t.where === 'lib' && orig.has(t.id) && orig.get(t.id) !== JSON.stringify(strip(t))) t.edited = true; });
        state.doc.customTypes = types.filter((t) => t.where === 'doc').map(strip);
        const libIds = new Set(types.filter((t) => t.where === 'lib').map((t) => t.id));
        // bibliotheek: wat in de editor als 'lib' staat; types die naar 'doc' verhuisd zijn eruit
        saveLibrary(types.filter((t) => t.where === 'lib').map(strip).concat(loadLibrary().filter((t) => !libIds.has(t.id) && !deleted.has(t.id) && !types.some((x) => x.id === t.id))));
        rebuildTypes();
        embedUsedTypes();
        emit('library');
        emit('doc', { reason: 'types' });
        commit('Fixturetypes');
        toast('Fixturetypes opgeslagen');
      } },
    ],
  });
}
