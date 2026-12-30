import { h, icon, clear, numInput, toast } from './dom.js';
import { state, on, getObj, getType, fixtures, updateObject, updateMany, select, selectedObjs, patchConflicts, footprint, setSetting, commit, emit } from '../core/store.js';
import { universes, isUniverseLive, liveUniverses, dmxStatus, homeOf } from '../core/dmx.js';
import { ifaceOptions } from '../core/network.js';
import { isMoving, ATTRS } from '../core/library.js';
import { testPattern } from '../core/testpattern.js';
import { registerPanel, renderPanel, isPanelShown, showPanel } from './docks.js';
import { contextMenu } from './dom.js';
import { goboChoices } from '../core/wheels.js';
import { showContext } from '../app/contextmenu.js';

// Vensters: Patch, Programmer, DMX-monitor, Netwerk (staan standaard onder, verplaatsbaar via docks.js)
export function initBottom(actions) {
  let sortKey = 'fid', sortDir = 1;
  let onlyUnpatched = false;
  let monUni = 1;
  const rp = () => renderPanel('patch'), rprog = () => renderPanel('prog'), rdmx = () => renderPanel('dmx');

  // ---------- PATCH ----------
  function renderPatch(pane) {
    const conflicts = patchConflicts();
    const list = fixtures().filter((f) => !onlyUnpatched || !(f.universe && f.address));
    const val = (f, k) => {
      const t = getType(f.typeId);
      switch (k) {
        case 'fid': return f.fid || 0;
        case 'name': return (f.name || t.name).toLowerCase();
        case 'type': return t.name;
        case 'addr': return (f.universe || 9999) * 1000 + (f.address || 999);
        case 'parent': return f.parent ? (getObj(f.parent)?.name || '') : '';
        default: return 0;
      }
    };
    list.sort((a, b) => { const x = val(a, sortKey), y = val(b, sortKey); return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    const sel = new Set(state.selection);
    const th = (k, label) => h('th', { onclick: () => { if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = 1; } rp(); } }, label, sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : '');

    // Snel doortypen: Enter of ↓ = volgende rij, ↑ (of ⇧Enter) = vorige. In Universe én Adres mag '2.101'.
    // Zolang je typt wordt het venster niet opnieuw getekend; live() werkt dan de andere vakjes bij.
    const liveRows = [];
    const live = () => { const c = patchConflicts(); liveRows.forEach((fn) => fn(c)); };
    const cell = (f, key, min, max) => {
      const now = () => String(getObj(f.id)?.[key] ?? '');
      const i = h('input', { class: 'cell', value: now(), 'data-key': key });
      i.addEventListener('focus', () => i.select());
      i.addEventListener('keydown', (e) => {
        e.stopPropagation();
        const dir = e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey) ? 'nextElementSibling' : e.key === 'ArrowUp' || e.key === 'Enter' ? 'previousElementSibling' : null;
        if (e.key === 'Escape') { i.value = now(); i.blur(); }
        if (!dir) return;
        e.preventDefault();
        const to = i.closest('tr')[dir]?.querySelector(`input[data-key="${key}"]`);
        if (to) { to.focus(); to.scrollIntoView({ block: 'nearest' }); } else i.blur();
      });
      i.addEventListener('click', (e) => e.stopPropagation());
      i.addEventListener('change', () => {
        const txt = i.value.trim().replace(',', '.');
        const both = key !== 'fid' && /^(\d+)\.(\d+)$/.exec(txt); // '2.101' = universe 2, adres 101 (zoals op de Hog)
        if (both && +both[1] >= 1 && +both[1] <= 63999 && +both[2] >= 1 && +both[2] <= 512) updateObject(f.id, { universe: +both[1], address: +both[2] }, { label: 'Patch' });
        else if (txt === '') updateObject(f.id, { [key]: null }, { label: 'Patch' });
        else if (/^\d+$/.test(txt)) updateObject(f.id, { [key]: Math.max(min, Math.min(max, +txt)) }, { label: 'Patch' });
        else toast(`"${i.value}" is geen geldig ${key === 'fid' ? 'nummer' : 'adres'} (bv. 101 of 2.101)`);
        i.value = now(); live();
      });
      liveRows.push(() => { if (i !== document.activeElement) i.value = now(); });
      return i;
    };
    const status = (f, c) => (c.has(f.id) ? h('span', { style: { color: 'var(--bad)' } }, 'Conflict') : !(f.universe && f.address) ? h('span', { style: { color: 'var(--warn)' } }, 'Niet gepatcht') : isUniverseLive(f.universe) ? h('span', { style: { color: 'var(--ok)' } }, '● Live') : h('span', { style: { color: 'var(--text-3)' } }, 'OK'));

    const rows = list.map((f) => {
      const t = getType(f.typeId);
      const end = h('td', { class: 'mono' }), st = h('td', {});
      const fill = (c) => { const o = getObj(f.id) || f; end.textContent = o.address ? o.address + footprint(o) - 1 : '—'; clear(st).append(status(o, c)); tr.classList.toggle('conflict', c.has(f.id)); };
      const tr = h('tr', { class: `${sel.has(f.id) ? 'sel' : ''} ${conflicts.has(f.id) ? 'conflict' : ''}` },
        h('td', {}, cell(f, 'fid', 0, 99999)),
        h('td', {}, f.name || t.name),
        h('td', { style: { color: 'var(--text-3)' } }, t.name),
        h('td', { class: 'addr' }, cell(f, 'universe', 1, 63999)),
        h('td', { class: 'addr' }, cell(f, 'address', 1, 512)),
        end,
        h('td', { class: 'mono' }, footprint(f)),
        h('td', {}, f.parent ? (getObj(f.parent)?.name || '') : '—'),
        st);
      fill(conflicts); liveRows.push(fill);
      tr.addEventListener('click', (e) => select(f.id, { toggle: e.shiftKey || e.metaKey || e.ctrlKey }));
      tr.addEventListener('dblclick', () => actions.frame([f.id]));
      tr.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!sel.has(f.id)) select(f.id); showContext(e.clientX, e.clientY); });
      return tr;
    });

    pane.append(
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn sm primary', onclick: () => actions.autoPatchDialog() }, 'Automatisch patchen…'),
        h('button', { class: 'btn sm', title: 'Patch overzetten naar de lichttafel', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); contextMenu(r.left, r.bottom + 4, [
          { label: 'Hog 4 (lijst + patchcommando\'s)…', onClick: () => actions.hogPatch() },
          '-',
          { label: 'Patchlijst (CSV, voor Excel)…', onClick: () => actions.exportPatch() },
        ], { title: 'Patch exporteren' }); } }, 'Naar lichttafel ▾'),
        h('button', { class: 'btn sm', title: 'Bouwschema met deze patch als PDF (⌘P)', onclick: () => import('../io/printPlan.js').then((m) => m.printPlan()) }, 'Bouwschema (PDF)…'),
        h('label', { class: 'check', style: { marginLeft: '8px' } }, h('input', { type: 'checkbox', checked: onlyUnpatched, onchange: (e) => { onlyUnpatched = e.target.checked; rp(); } }), 'Alleen niet-gepatcht'),
        h('span', { class: 'spacer', style: { flex: 1 } }),
        h('span', { class: 'hint' }, `${fixtures().length} fixtures · ${fixtures().reduce((s, f) => s + footprint(f), 0)} kanalen · ${conflicts.size ? `${conflicts.size} met conflict` : 'geen conflicten'} · typ 101 of 2.101 en druk op Enter voor de volgende lamp`)),
      list.length ? h('table', { class: 'grid' },
        h('thead', {}, h('tr', {}, th('fid', 'Nr'), th('name', 'Naam'), th('type', 'Type'), th('addr', 'Universe'), h('th', {}, 'Adres'), h('th', {}, 'Eind'), h('th', {}, 'Kan.'), th('parent', 'Hangt aan'), h('th', {}, 'Status'))),
        h('tbody', {}, ...rows))
        : h('div', { class: 'empty' }, h('b', {}, 'Nog geen fixtures'), 'Sleep fixtures uit de bibliotheek in je ontwerp.'));
  }

  // ---------- PROGRAMMER ----------
  function renderProg(pane) {
    const fx = selectedObjs().filter((o) => o.type === 'fixture');
    const anyLive = fx.some((f) => f.universe && isUniverseLive(f.universe));
    const test = testPattern.running;
    pane.append(h('div', { class: 'toolbar' },
      h('span', { class: 'hint' }, fx.length ? `${fx.length} fixture(s) geselecteerd — dit is de previewstand die je ziet zolang er geen live DMX binnenkomt.` : 'Selecteer fixtures om hun previewstand (zonder console) in te stellen.'),
      h('span', { style: { flex: 1 } }),
      h('button', { class: 'btn sm', onclick: () => { updateMany(fixtures().map((f) => f.id), (f) => ({ preview: { ...(f.preview || {}), intensity: 1 } }), { label: 'Alles aan' }); } }, 'Alles aan'),
      h('button', { class: 'btn sm', onclick: () => { updateMany(fixtures().map((f) => f.id), (f) => ({ preview: { ...(f.preview || {}), intensity: 0 } }), { label: 'Alles uit' }); } }, 'Alles uit'),
      h('button', { class: `btn sm ${test ? 'primary' : ''}`, title: 'Interne test-DMX voor alle gepatchte fixtures (zonder console)', onclick: () => { testPattern.toggle(); rprog(); } }, test ? '■ Stop testpatroon' : '▶ Testpatroon')));
    if (anyLive) pane.append(h('div', { class: 'hint', style: { padding: '8px 16px', color: 'var(--warn)' } }, 'Let op: een deel van de selectie krijgt live DMX van de console; die waarden gaan voor.'));
    if (!fx.length) return;

    const p0 = fx[0].preview || {};
    const setPrev = (patch, record) => {
      fx.forEach((f) => { f.preview = { ...(f.preview || {}), ...patch }; emit('object', { id: f.id, patch: { preview: f.preview } }); });
      if (record) commit('Preview', { structural: false });
    };
    const fader = (label, key, min, max, def, fmt) => {
      const v = p0[key] ?? def;
      const outp = h('output', {}, fmt(v));
      const r = h('input', { type: 'range', min, max, step: (max - min) / 1000, value: v });
      r.addEventListener('input', () => { outp.textContent = fmt(+r.value); setPrev({ [key]: +r.value }, false); });
      r.addEventListener('change', () => setPrev({ [key]: +r.value }, true));
      return h('div', { class: 'fader' }, h('label', {}, label), r, outp);
    };
    const moving = fx.some((f) => isMoving(getType(f.typeId)));
    // schuiven lopen over het echte bereik van de lamp en beginnen op de startpositie
    const mv0 = fx.find((f) => isMoving(getType(f.typeId))), mt = mv0 && getType(mv0.typeId);
    const home0 = mv0 ? homeOf(mv0) : { pan: 0, tilt: 0 };
    const panMax = Math.max((mt?.pan || 540) / 2, Math.abs(home0.pan)), tiltMax = Math.max((mt?.tilt || 270) / 2, Math.abs(home0.tilt));
    const col = h('input', { type: 'color', value: p0.color || '#ffffff' });
    col.addEventListener('input', () => setPrev({ color: col.value }, false));
    col.addEventListener('change', () => setPrev({ color: col.value }, true));
    const SW = ['#ffffff', '#ffd2a0', '#ff2a1a', '#ff8a00', '#ffe600', '#28e02c', '#00d7ff', '#1a3cff', '#7a2bff', '#ff2ac8'];
    pane.append(h('div', { class: 'prog' },
      h('div', {},
        fader('Intensiteit', 'intensity', 0, 1, state.doc.settings.designLight ? 1 : 0, (v) => `${Math.round(v * 100)}%`),
        fader('Zoom', 'zoom', 0, 1, 0.5, (v) => { const t = getType(fx[0].typeId); return `${Math.round(t.beam.min + (t.beam.max - t.beam.min) * v)}°`; })),
      h('div', {},
        moving ? fader('Pan', 'pan', -panMax, panMax, home0.pan, (v) => `${Math.round(v)}°`) : h('div', { class: 'hint' }, 'Conventionele fixtures richt je met het richtpunt (rechts).'),
        moving ? fader('Tilt', 'tilt', -tiltMax, tiltMax, home0.tilt, (v) => `${Math.round(v)}°`) : null),
      h('div', {},
        h('div', { class: 'fader' }, h('label', {}, 'Kleur'), h('div', { class: 'color' }, col, h('button', { class: 'btn sm', onclick: () => setPrev({ color: null }, true) }, 'Geen'))),
        h('div', { class: 'swatches', style: { marginTop: '6px', marginLeft: '90px' } }, ...SW.map((c) => h('div', { class: 'sw', style: { background: c }, onclick: () => { col.value = c; setPrev({ color: c }, true); } }))),
        goboPicker(),
        prismToggle(),
        animToggle())));
    function animToggle() {
      const t = getType(fx[0].typeId);
      if (!t.channels.some((c) => c.attr === 'anim' || c.attr === 'animRot' || /anim/i.test(c.label || ''))) return null;
      return h('label', { class: 'check', style: { marginTop: '6px', marginLeft: '90px' } },
        h('input', { type: 'checkbox', checked: !!p0.anim, onchange: (e) => setPrev({ anim: e.target.checked }, true) }), 'Animatiewiel');
    }
    function prismToggle() {
      const t = getType(fx[0].typeId);
      if (!t.channels.some((c) => c.attr === 'prism')) return null;
      return h('label', { class: 'check', style: { marginTop: '10px', marginLeft: '90px' } },
        h('input', { type: 'checkbox', checked: !!p0.prism, onchange: (e) => setPrev({ prism: e.target.checked }, true) }), 'Prisma');
    }
    function goboPicker() {
      const t = getType(fx[0].typeId);
      const list = goboChoices(t).map((img, i) => ({ img, name: `Gobo ${i + 1}` }));
      if (!list.length) return null;
      const cur = p0.gobo;
      return h('div', { style: { marginTop: '12px' } },
        h('div', { class: 'fader' }, h('label', {}, "Gobo"), h('div', { class: 'gobo-row' },
          h('button', { class: `gobo-btn ${cur == null ? 'on' : ''}`, title: 'Open', onclick: () => { setPrev({ gobo: null }, true); rprog(); } }, 'Open'),
          ...list.map((g, i) => h('button', { class: `gobo-btn ${cur === i ? 'on' : ''}`, title: g.name || `Gobo ${i + 1}`, onclick: () => { setPrev({ gobo: i }, true); rprog(); } },
            h('img', { src: g.img.startsWith('data:') ? g.img : `./gobos/${g.img}`, alt: '' }))))),
        fader('Gobo draaien', 'goboSpin', -3, 3, 0, (v) => (Math.abs(v) < 0.05 ? 'stil' : `${v > 0 ? '↻' : '↺'} ${Math.abs(v).toFixed(1)}`)));
    }
  }

  // ---------- DMX MONITOR ----------
  let monGrid = null;
  function renderDmx(pane) {
    const patched = [...new Set(fixtures().map((f) => f.universe).filter(Boolean))];
    const opts = [...new Set([...patched, ...liveUniverses(), monUni])].sort((a, b) => a - b);
    const sel = h('select', { class: 'inp', style: { width: '160px' }, onchange: (e) => { monUni = +e.target.value; rdmx(); } },
      ...opts.map((u) => h('option', { value: u, selected: u === monUni }, `Universe ${u}${isUniverseLive(u) ? ' ● live' : ''}`)));
    const e = universes.get(monUni);
    pane.append(h('div', { class: 'toolbar' }, sel,
      h('span', { class: 'hint' }, e ? `Bron: ${e.proto === 'artnet' ? 'Art-Net' : e.proto === 'sacn' ? 'sACN' : 'testpatroon'} ${e.from || ''}` : 'Geen data ontvangen op deze universe'),
      h('span', { style: { flex: 1 } }),
      h('span', { class: 'hint' }, 'Blauwe streep = startadres van een fixture')));
    const starts = new Map();
    const used = new Set();
    fixtures().filter((f) => f.universe === monUni && f.address).forEach((f) => { starts.set(f.address, f); for (let i = 0; i < footprint(f); i++) used.add(f.address + i); });
    monGrid = h('div', { class: 'dmx-grid' });
    for (let i = 1; i <= 512; i++) {
      const f = starts.get(i);
      const c = h('div', { class: `dmx-cell ${f ? 'start' : ''} ${used.has(i) ? 'used' : ''}`, title: f ? `${f.fid} ${f.name || getType(f.typeId).name}` : '' },
        h('div', { class: 'bar' }), h('span', { class: 'n' }, i), h('span', { class: 'v' }, ''));
      monGrid.append(c);
    }
    pane.append(monGrid);
    updateMon();
  }
  function updateMon() {
    if (!monGrid || !isPanelShown('dmx') || !document.body.contains(monGrid)) return;
    const e = universes.get(monUni);
    const cells = monGrid.children;
    for (let i = 0; i < 512; i++) {
      const v = e ? e.data[i] : 0;
      const c = cells[i];
      if (c._v === v) continue;
      c._v = v;
      c.children[0].style.height = `${(v / 255) * 100}%`;
      c.children[2].textContent = v ? v : '';
    }
  }
  setInterval(updateMon, 100);

  // ---------- NETWERK ----------
  async function renderNet(pane) {
    const s = state.doc.settings;
    const el = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '18px', padding: '12px 16px' } });
    pane.append(el);
    if (!window.rigview) {
      el.append(h('div', { class: 'hint' }, 'Je draait RigView nu in de browser. Live Art-Net/sACN werkt alleen in de Mac-app (npm start). Met “Testpatroon” in de Programmer kun je wel de DMX-weergave testen.'));
      return;
    }
    const ifs = await window.rigview.interfaces();
    const apply = () => window.rigview.configureDmx({ artnet: s.artnetEnabled, sacn: s.sacnEnabled, iface: s.iface, sacnUniverses: sacnList() });
    const ifSel = h('select', { class: 'inp', onchange: (e) => { setSetting('iface', e.target.value); apply(); } }, ...ifaceOptions(ifs, s.iface));
    const netBox = h('div', { style: { display: 'grid', gap: '6px' } });
    if (window.rigview.netStatus) netCard(netBox);
    el.append(
      h('div', {},
        h('div', { class: 'group-h', style: { padding: '0 0 8px' } }, 'Netwerk van de Mac'), netBox),
      h('div', {},
        h('div', { class: 'group-h', style: { padding: '0 0 8px' } }, 'Ingangen'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.artnetEnabled, onchange: (e) => { setSetting('artnetEnabled', e.target.checked); apply(); } }), 'Art-Net ontvangen (UDP 6454)'),
        h('div', { style: { height: '6px' } }),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.sacnEnabled, onchange: (e) => { setSetting('sacnEnabled', e.target.checked); apply(); } }), 'sACN / E1.31 ontvangen (multicast)'),
        h('div', { style: { height: '10px' } }),
        h('div', { class: 'row' }, h('label', {}, 'Netwerkkaart'), ifSel),
        h('div', { style: { height: '6px' } }),
        h('label', { class: 'check', title: 'De Hog telt Art-Net vanaf universe 0 (poort 0/0). Met dit aan is dat in RigView universe 1.' },
          h('input', { type: 'checkbox', checked: s.artnetZeroBased, onchange: (e) => setSetting('artnetZeroBased', e.target.checked) }), 'Art-Net universe 0 = universe 1')),
      h('div', {},
        h('div', { class: 'group-h', style: { padding: '0 0 8px' } }, 'Ontvangen'),
        h('div', { class: 'hint', id: 'net-live' }, '…')),
      h('div', {},
        h('div', { class: 'group-h', style: { padding: '0 0 8px' } }, 'Hog koppelen'),
        h('ol', { class: 'hint', style: { margin: 0, paddingLeft: '18px' } },
            h('li', {}, 'Netwerkkabel van de FixtureNet-poort van de Hog naar je Mac (bv. via een USB-netwerkadapter, dan blijft je wifi vrij).'),
            h('li', {}, 'RigView zet het adres van de Mac zelf goed (links, standaard 10.0.0.2 / 255.0.0.0). De Hog moet in hetzelfde bereik zitten met een ander adres, bv. 10.0.0.1.'),
            h('li', {}, 'Op de Hog: Setup → Network → de processor (bv. "Processor 1") → Settings → tab Output → Add Mapping → Art-Net. Port 0/0 = universe 1, 0/1 = universe 2. Druk op OK.'),
            h('li', {}, 'Patch in RigView dezelfde universe/adressen als op de Hog. De pil rechtsboven wordt groen zodra er data binnenkomt.'))));
    const live = () => {
      const box = document.getElementById('net-live');
      if (!box) return;
      const lu = liveUniverses();
      clear(box).append(
        h('div', {}, `Netwerkkaart: ${dmxStatus.card ? `${dmxStatus.card.name} · ${dmxStatus.card.address}${dmxStatus.card.auto ? ' (automatisch)' : ''}` : 'geen verbinding'}`),
        h('div', {}, `Art-Net: ${dmxStatus.artnet ? `aan · ${dmxStatus.artnetRate} pakketten/s` : 'uit'}`),
        h('div', {}, `sACN: ${dmxStatus.sacn ? `aan · ${dmxStatus.sacnRate} pakketten/s` : 'uit'}`),
        h('div', { style: { marginTop: '6px', color: lu.length ? 'var(--ok)' : 'var(--text-3)' } }, lu.length ? `Live universes: ${lu.join(', ')}` : 'Nog geen live universes'),
        ...(dmxStatus.sources || []).map((src) => h('div', {}, `• ${src.name} → ${src.universes.join(', ')}`)),
        ...(dmxStatus.errors || []).map((er) => h('div', { style: { color: 'var(--bad)' } }, er)));
    };
    live();
    clearInterval(renderNet._t);
    renderNet._t = setInterval(() => { if (isPanelShown('net')) live(); }, 1000);
  }

  // Netwerk van de Mac: adres dat RigView bij het openen op de netwerkkabel zet
  async function netCard(box, n) {
    if (!n) n = await window.rigview.netStatus();
    if (!n.supported) { clear(box).append(h('div', { class: 'hint' }, 'Werkt alleen in de geïnstalleerde Mac-app.')); return; }
    const p = n.profile, names = [...new Set([...n.services.map((s) => s.name), ...(p.service ? [p.service] : [])])];
    const done = (r) => { if (r.error) toast(r.error); netCard(box, r); };
    const save = (patch) => window.rigview.netSave(patch).then(done);
    const inp = (k) => h('input', { class: 'inp', value: p[k], onchange: (e) => save({ [k]: e.target.value }) });
    const sel = (k, opts) => h('select', { class: 'inp', onchange: (e) => save({ [k]: e.target.value }) }, ...opts.map(([v, t]) => h('option', { value: v, selected: v === p[k] }, t)));
    clear(box).append(
      h('div', { class: 'hint', style: { color: n.ok === true ? 'var(--ok)' : n.ok === false ? 'var(--bad)' : 'var(--text-3)' } }, n.text),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.on, onchange: (e) => save({ on: e.target.checked }) }), 'Vanzelf goed zetten bij openen'),
      h('div', { class: 'row' }, h('label', {}, 'Adres'), sel('mode', [['manual', 'Vast adres'], ['dhcp', 'Automatisch (DHCP)']])),
      ...(p.mode === 'manual' ? [h('div', { class: 'row' }, h('label', {}, 'IP van de Mac'), inp('ip')), h('div', { class: 'row' }, h('label', {}, 'Subnetmasker'), inp('mask'))] : []),
      h('div', { class: 'row' }, h('label', {}, 'Adapter'), sel('service', [['', 'Vanzelf (waar een kabel in zit)'], ...names.map((x) => [x, x])])),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' } },
        h('button', { class: 'btn sm', onclick: () => window.rigview.netApply().then(done) }, 'Nu naar RigView zetten'),
        h('button', { class: 'btn sm', onclick: () => window.rigview.netRestore().then(done) }, 'Uitzetten en terugzetten')));
  }

  function sacnList() { return [...new Set(fixtures().map((f) => f.universe).filter(Boolean))]; }

  const wrap = (fn) => (el) => { clear(el); el.classList.add('pane'); fn(el); };
  registerPanel('patch', { title: () => 'Patch', badge: () => { const c = patchConflicts().size; return c ? h('span', { class: 'tab-badge bad' }, `⚠ ${c}`) : null; }, render: wrap(renderPatch) });
  registerPanel('prog', { title: () => 'Programmer', render: wrap(renderProg) });
  registerPanel('dmx', { title: () => 'DMX-monitor', render: wrap(renderDmx) });
  registerPanel('net', { title: () => 'Netwerk', render: wrap(renderNet) });

  let pend = false;
  const soon = () => {
    if (pend) return; pend = true;
    requestAnimationFrame(() => {
      pend = false;
      const a = document.activeElement;
      const typing = a && a.tagName === 'INPUT' && a.type !== 'range' && a.closest('.panel-body');
      if (!typing) { rp(); rprog(); }
    });
  };
  ['doc', 'selection', 'changed'].forEach((e) => on(e, soon));
  on('object', ({ patch }) => { if (!patch.preview) soon(); });
  const MAP = { patch: 'patch', prog: 'prog', dmx: 'dmx', netwerk: 'net', net: 'net' };
  on('show-bottom', (t) => showPanel(MAP[t] || t));
  // sACN-groepen bijwerken als patch verandert
  on('changed', () => window.rigview?.setSacnUniverses(sacnList()));
}
