// RigView – Instellingen: groot menu met pagina's (links de pagina's, rechts de inhoud).
// Ontwerp-instellingen (haze, ontwerplicht…) gaan mee in het ontwerpbestand;
// app-voorkeuren (thema, vensters, koppelingen, kwaliteit) blijven op deze Mac.
import { h, clear, modal, toast, icon } from './dom.js';
import { state, setSetting, on } from '../core/store.js';
import { getPrefs, setPref, resetPrefs } from '../core/prefs.js';
import { applyNetwork, ifaceOptions } from '../core/network.js';
import { dmxStatus, liveUniverses } from '../core/dmx.js';
import { THEMES } from './themes.js';
import { LAYOUT_PRESETS, applyPreset } from './layout.js';
import { panelList, panelWhere, movePanel } from './docks.js';
import { openLogin, logout, refreshAccount } from './account.js';
import { VIEW_LAYOUTS } from '../three/multiView.js';
import * as src from '../io/sources.js';

const PAGES = [
  ['account', 'GDTF Share-account', 'fixture'],
  ['algemeen', 'Algemeen', 'gear'],
  ['weergave', 'Rendering', 'bulb'],
  ['vensters', 'Vensters & indeling', 'grid'],
  ['thema', 'Uiterlijk', 'label'],
  ['koppelingen', 'Console & DMX', 'network'],
  ['bibliotheek', 'Bibliotheek', 'fixture'],
  ['bewerken', 'Bewerken', 'move'],
  ['toetsen', 'Sneltoetsen', 'help'],
  ['over', 'Over & updates', 'save'],
];

function gpuLabel() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch (e) { return 'onbekend'; }
}

// ---------- bouwstenen ----------
const S = () => state.doc.settings;
const sec = (title, ...kids) => h('div', { class: 'set-sec' }, h('h5', {}, title), ...kids);
const row = (label, control, hint) => h('div', { class: 'set-row' }, h('label', {}, label), h('div', { class: 'set-ctl' }, control, hint ? h('div', { class: 'hint' }, hint) : null));

function slider(get, set, min, max, step, fmt) {
  const out = h('output', {}, fmt(get()));
  const r = h('input', { type: 'range', min, max, step, value: get() });
  r.addEventListener('input', () => { out.textContent = fmt(+r.value); set(+r.value); });
  return h('div', { class: 'set-slider' }, r, out);
}
function check(get, set, label) {
  return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!get(), onchange: (e) => set(e.target.checked) }), label);
}
function seg(get, set, opts) {
  const box = h('div', { class: 'seg' });
  const draw = () => clear(box).append(...opts.map(([v, t]) => h('button', { class: `tb ${get() === v ? 'on' : ''}`, onclick: () => { set(v); draw(); } }, t)));
  draw();
  return box;
}
function select(get, set, opts) {
  return h('select', { class: 'inp', onchange: (e) => set(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v, selected: get() === v }, t)));
}
const pct = (v) => `${Math.round(v * 100)}%`;
const ds = (k) => [() => S()[k], (v) => setSetting(k, v)];
const pf = (k) => [() => k.split('.').reduce((o, x) => o[x], getPrefs()), (v) => setPref(k, v)];

// ---------- pagina's ----------
const pages = {
  algemeen: () => [
    sec('Ontwerp',
      row('Ontwerplicht', check(...ds('designLight'), 'Lampen zonder live DMX branden op hun previewstand'), 'Handig om je ontwerp te zien zonder console.'),
      row('Moving heads', check(() => S().motorFlow !== false, (v) => setSetting('motorFlow', v), 'Bewegen vloeiend, met motorsnelheid'), 'Uit = meteen op de nieuwe stand springen. In Bouwen springen ze altijd.'),
      row('Motorsnelheid', slider(() => S().motorSpeed || 1, (v) => setSetting('motorSpeed', v), 0.3, 2, 0.05, pct), '100% = hele pan (540°) in ongeveer 2,5 s. Per lamptype aan te passen in de fixture-editor.'),
      row('Ontwerpnaam', (() => { const i = h('input', { class: 'inp', value: state.doc.name }); i.addEventListener('keydown', (e) => e.stopPropagation()); i.addEventListener('change', () => { state.doc.name = i.value; setSetting('labels', S().labels); }); return i; })())),
    sec('Opslaan',
      h('p', { class: 'hint' }, 'Je laatste sessie wordt automatisch bewaard. Met ⌘S sla je een .rigview-bestand op dat je kunt meenemen naar elke Mac.')),
  ],

  weergave: () => [
    sec('Stand',
      row('Weergave', seg(...ds('viewMode'), [['stage', 'Stage (licht & haze)'], ['build', 'Bouwen (droog, maten)']]), 'Wisselen kan ook met Tab.')),
    sec('Licht & lucht',
      row('Haze', slider(...ds('haze'), 0, 1, 0.01, pct)),
      row('Werklicht', slider(...ds('ambient'), 0, 0.5, 0.005, (v) => pct(v * 2))),
      row('Gloed (bloom)', slider(...ds('bloom'), 0, 2, 0.01, pct))),
    sec('Prestaties (deze Mac)',
      row('Kwaliteit', select(...ds('quality'), [['low', 'Snel – aanrader voor Intel-Mac'], ['medium', 'Gemiddeld'], ['high', 'Mooi – zware grafische kaart']]), `Grafische kaart: ${gpuLabel()}`),
      row('Schaduwen', check(...ds('shadows'), 'Schaduwen (alleen in Mooi)'))),
    sec('Hulplijnen',
      row('Vloerraster', check(...ds('floorGrid'), 'Raster van 1 m')),
      row('Fixture-labels', check(...ds('labels'), 'Nummers bij de lampen (L)')),
      row('Maten', check(...ds('dimensions'), 'Lengtes en hoogtes in de Bouwen-stand')),
      row('Richtlijnen', check(...ds('focusLines'), 'Stippellijn naar het richtpunt in de Bouwen-stand'))),
    sec('Bouwen-stand',
      row('Helderheid', slider(...ds('buildBrightness'), 0.3, 3, 0.05, pct), 'Los van het werklicht in Stage. Ook te regelen in de balk linksboven in Bouwen.'),
      row('Achtergrond', seg(...ds('buildBg'), [['dark', 'Donker'], ['grey', 'Grijs'], ['light', 'Licht']]))),
  ],

  vensters: () => {
    const cellsBox = h('div');
    const drawCells = () => {
      const p = getPrefs().views;
      const n = { 1: 1, '2h': 2, '2v': 2, 3: 3, 4: 4 }[p.layout] || 1;
      clear(cellsBox).append(...Array.from({ length: n - 1 }, (_, k) => row(`Vak ${k + 2}`, select(() => p.cells[k + 1], (v) => { const a = [...getPrefs().views.cells]; a[k + 1] = v; setPref('views.cells', a); }, [['persp', '3D'], ['top', 'Boven (plot)'], ['front', 'Voor'], ['side', 'Zij']]))));
      if (n === 1) cellsBox.append(h('p', { class: 'hint' }, 'Kies hierboven een indeling met meerdere vakken.'));
    };
    drawCells();
    const tiles = h('div', { class: 'vl-tiles' }, ...Object.entries(VIEW_LAYOUTS).map(([k, name]) =>
      h('button', { class: `vl-tile ${String(getPrefs().views.layout) === k ? 'on' : ''}`, title: name, onclick: (e) => { setPref('views.layout', k); e.currentTarget.parentNode.querySelectorAll('.vl-tile').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); drawCells(); } },
        h('div', { class: `vl-ico l${k}` }, ...Array.from({ length: { 1: 1, '2h': 2, '2v': 2, 3: 3, 4: 4 }[k] }, () => h('i'))), h('span', {}, name))));
    return [
      sec('Snel kiezen',
        h('div', { class: 'btns' }, ...Object.entries(LAYOUT_PRESETS).map(([k, p]) => h('button', { class: 'btn sm', onclick: () => { applyPreset(k); toast(`Indeling: ${p.name}`); reopen('vensters'); } }, p.name)))),
      sec('Aanzichten (meerdere kanten tegelijk)', tiles, cellsBox,
        h('p', { class: 'hint' }, 'Extra vakken zijn zuinig: zonder schaduwen en nagloed, en ze verversen minder vaak. In elk vak kies je linksboven welk aanzicht.')),
      sec('Vensters',
        h('p', { class: 'hint' }, 'Zet elk venster links, rechts of onder (of verberg het). Je kunt ook een tabblad naar een andere kant slepen, of er met rechts op klikken.'),
        ...panelList().map((p) => row(p.title().replace(/ \(\d+\)$/, ''), seg(() => panelWhere(p.id), (v) => movePanel(p.id, v), [['left', 'Links'], ['right', 'Rechts'], ['bottom', 'Onder'], ['hidden', 'Uit']]))),
      ),
      sec('Bouwen-modus',
        row('Onderbalk', check(...pf('layout.hideDockInBuild'), 'Patch, Programmer enz. verbergen in Bouwen (met P of het menu Patch haal je hem toch even terug)'))),
      sec('Afmetingen',
        row('Breedte links', slider(...pf('layout.leftW'), 200, 560, 1, (v) => `${v}px`)),
        row('Breedte rechts', slider(...pf('layout.rightW'), 200, 560, 1, (v) => `${v}px`)),
        row('Hoogte onder', slider(...pf('layout.dockH'), 120, 600, 1, (v) => `${v}px`)),
        h('p', { class: 'hint' }, 'Je kunt de randen ook gewoon met de muis verslepen.'),
        h('button', { class: 'btn sm', onclick: () => { resetPrefs('layout'); resetPrefs('views'); reopen('vensters'); } }, 'Standaardindeling herstellen')),
    ];
  },

  thema: () => [
    sec('Thema', h('div', { class: 'theme-grid' }, ...Object.entries(THEMES).map(([k, t]) =>
      h('button', { class: `theme-card ${getPrefs().theme === k ? 'on' : ''}`, onclick: () => { setPref('theme', k); reopen('thema'); } },
        h('div', { class: 'theme-prev', style: { background: t.vars.bg } },
          h('i', { style: { background: t.vars.panel } }), h('i', { style: { background: t.vars['panel-3'] } }), h('i', { style: { background: t.vars.accent } })),
        h('span', {}, t.name))))),
    sec('Accentkleur',
      row('Kleur', h('div', { class: 'color' },
        (() => { const c = h('input', { type: 'color', value: getPrefs().accent || THEMES[getPrefs().theme]?.vars.accent || '#ffb020' }); c.addEventListener('input', () => setPref('accent', c.value)); return c; })(),
        h('button', { class: 'btn sm', onclick: () => { setPref('accent', ''); reopen('thema'); } }, 'Van thema')))),
    sec('Grootte',
      row('Interface', slider(...pf('uiScale'), 0.8, 1.3, 0.05, pct), window.rigview ? 'Maakt alle knoppen en tekst groter of kleiner.' : 'Werkt in de Mac-app.')),
  ],

  koppelingen: () => {
    const live = h('div', { class: 'hint' });
    const upd = () => {
      const lu = liveUniverses();
      live.innerHTML = '';
      live.append(
        h('div', {}, `Art-Net: ${dmxStatus.artnet ? `aan · ${dmxStatus.artnetRate || 0} pk/s` : 'uit'}  ·  sACN: ${dmxStatus.sacn ? `aan · ${dmxStatus.sacnRate || 0} pk/s` : 'uit'}`),
        h('div', { style: { color: lu.length ? 'var(--ok)' : 'var(--text-3)' } }, lu.length ? `Live universes: ${lu.join(', ')}` : 'Nog geen live data'),
        ...(dmxStatus.sources || []).map((s) => h('div', {}, `• ${s.name} → ${s.universes.join(', ')}`)));
    };
    upd();
    const t = setInterval(() => { if (!document.body.contains(live)) clearInterval(t); else upd(); }, 1000);

    const ifSel = h('select', { class: 'inp', onchange: (e) => { setSetting('iface', e.target.value); applyNetwork(); } }, h('option', { value: '0.0.0.0' }, 'Automatisch'));
    window.rigview?.interfaces().then((ifs) => { clear(ifSel).append(...ifaceOptions(ifs, S().iface)); });

    return [
      sec('DMX-ingang (van je lichttafel)',
        row('Art-Net', check(...[() => S().artnetEnabled, (v) => { setSetting('artnetEnabled', v); applyNetwork(); }], 'Ontvangen op UDP-poort 6454')),
        row('sACN / E1.31', check(...[() => S().sacnEnabled, (v) => { setSetting('sacnEnabled', v); applyNetwork(); }], 'Ontvangen via multicast (universes uit je patch)')),
        row('Netwerkkaart', ifSel, 'Automatisch volgt vanzelf de kaart waar je Mac en de tafel op zitten.'),
        row('Universe-telling', check(...ds('artnetZeroBased'), 'Art-Net universe 0 = universe 1 (zoals de Hog: poort 0/0 = universe 1)')),
        row('Focus nadoen', check(() => !!S().simFocus, (v) => setSetting('simFocus', v), 'Gobo wordt vaag als de focus niet bij de afstand past'), 'Benadering: focus 0 = dichtbij, vol = ver. Uit = gobo altijd scherp. Iris en frost werken altijd.'),
        row('Shutter-vangnet', check(() => S().shutterGuard !== false, (v) => setSetting('shutterGuard', v), 'Dimmer open maar shutter volgens profiel dicht → toch licht geven'), 'Voorkomt donkere lampen als het profiel net anders is dan op je tafel. Live DMX laat zien wanneer dit gebeurt.'),
        row('Status', live)),
      sec('Hog koppelen',
        h('p', { class: 'hint' }, 'Hog 4: Setup → Network → de processor → Settings → tab Output → Add Mapping → Art-Net (port 0/0 = universe 1). Druk op OK.'),
        h('button', { class: 'btn sm', onclick: () => { closeCurrent(); window.__rvActions?.showPanel('net'); } }, 'Netwerkvenster openen')),
    ];
  },

  account: () => {
    const box = h('div', {});
    const draw = (st) => {
      clear(box);
      if (st.unavailable) { box.append(h('p', { class: 'hint' }, 'Inloggen bij GDTF Share kan alleen in de Mac-app.')); return; }
      box.append(
        row('Status', h('b', {}, st.saved ? `Ingelogd als ${st.user}` : 'Niet ingelogd')),
        row('', h('div', { class: 'btns' },
          st.saved ? h('button', { class: 'btn sm', onclick: async () => { await logout(); reopen('account'); } }, 'Uitloggen') : null,
          h('button', { class: `btn sm ${st.saved ? '' : 'primary'}`, onclick: () => { closeCurrent(); openLogin(); } }, st.saved ? 'Ander account…' : 'Inloggen…'))));
    };
    refreshAccount().then(draw);
    return [
      sec('GDTF Share',
        h('p', { class: 'hint' }, 'Met je (gratis) GDTF Share-account zie je alle fixtures van GDTF Share in de Bibliotheek, en krijgen lampen het echte 3D-model van de fabrikant. Je login staat altijd ook rechtsboven in de balk.'),
        box),
    ];
  },

  bibliotheek: () => {
    const gs = h('div', { class: 'hint' }, 'Status laden…');
    refreshAccount().then((st) => {
      clear(gs).append(st.unavailable ? 'Alleen in de Mac-app.' : st.saved ? h('span', {}, `Ingelogd als ${st.user}. `) : h('span', {}, 'Niet ingelogd. '),
        st.unavailable ? '' : h('button', { class: 'btn sm', onclick: () => reopen('account') }, 'Account…'));
    });
    return [
      sec('Fixturebronnen',
        row('Open Fixture Library', check(...pf('sources.ofl'), 'Gratis, zonder account (± 700 fixtures)')),
        row('GDTF Share', gs, 'Officiële bestanden van fabrikanten (gratis account op gdtf-share.com).'),
        h('button', { class: 'btn sm primary', onclick: () => { closeCurrent(); window.__rvActions?.fixtureBrowser(); } }, icon('search'), 'Fixtures zoeken')),
      sec('Mijn bibliotheek',
        h('p', { class: 'hint' }, 'Fixtures die je gebruikt of importeert komen in Mijn bibliotheek en zijn daarna in elk ontwerp op deze Mac beschikbaar. Rechtsklik op een fixture in het venster Bibliotheek om hem te bewerken of te verwijderen.'),
        h('button', { class: 'btn sm', onclick: () => { closeCurrent(); window.__rvActions?.fixtureEditor(); } }, icon('edit'), 'Fixture-editor openen')),
    ];
  },

  bewerken: () => [
    sec('Uitlijnen',
      row('Raster', check(...ds('snap'), 'Uitlijnen bij verplaatsen en draaien (S)')),
      row('Stap verplaatsen', slider(...ds('snapMove'), 0.01, 1, 0.01, (v) => `${v.toFixed(2)} m`)),
      row('Stap draaien', slider(...ds('snapRotate'), 1, 90, 1, (v) => `${v}°`))),
  ],

  toetsen: () => [sec('Sneltoetsen', h('div', { class: 'keys' }, ...[
    ['W / E / Q', 'Verplaatsen / draaien / selecteren'], ['Tab', 'Stage ↔ Bouwen'], ['1 2 3 4', '3D / boven / voor / zij'],
    ['F', 'Inzoomen op selectie'], ['A', 'Richten op klik'], ['M', 'Meten (⇧ recht, ⌥ niet vastklikken, Esc stopt / wist)'], ['← → ↑ ↓', 'Verschuiven met de rasterstap (⇧ ×10, ⌥ ↑↓ hoogte; lamp op truss: ← → langs de truss)'], ['S', 'Uitlijnen aan/uit'], ['L', 'Labels aan/uit'],
    ['⌘K', 'Zoek een functie (alles is hier te vinden)'], ['⌘D', 'Dupliceren'], ['⌘C / ⌘X / ⌘V', 'Kopiëren / knippen / plakken'], ['⌫', 'Verwijderen'], ['⌘F', 'Fixture zoeken in bibliotheek'],
    ['B / O / I / P / U', 'Venster Bibliotheek / Ontwerp / Eigenschappen / Patch / Universes aan/uit'], ['Rechtsklik', 'Menu (ook ctrl+klik of twee vingers op de trackpad)'], ['⌘Z / ⇧⌘Z', 'Ongedaan maken / opnieuw'], ['⌘S', 'Opslaan'], ['⌘,', 'Instellingen'],
    ['⇧ / ⌘ + klik', 'Meerdere selecteren'], ['⌘ + slepen', 'Rechthoek-selectie'], ['⌥ + klik', 'Truss van een fixture kiezen'],
    ['Pijltjes', 'Verschuiven (⇧ = grote stap, ⌥ = hoogte)'], ['Rechts slepen', 'Schuiven'], ['Dubbelklik', 'Inzoomen'],
  ].map(([k, v]) => h('div', { class: 'key-row' }, h('span', { class: 'kbd' }, k), h('span', {}, v)))))],

  over: () => {
    const ver = h('b', {}, '…');
    (window.rigview?.version?.() || Promise.resolve('browser')).then((v) => (ver.textContent = v));
    return [
      sec('RigView', row('Versie', ver), row('Code', h('span', { class: 'hint' }, 'github.com/twfapp/rigview (privé)'))),
      sec('Bronnen fixturebibliotheek',
        h('p', { class: 'hint' }, 'QLC+ fixture definitions en gobo-afbeeldingen (© Massimo Callegari e.a., Apache License 2.0) en Open Fixture Library (MIT). Omgezet naar het RigView-formaat. GDTF Share-bestanden worden met je eigen account gedownload.')),
      sec('Updates',
        h('p', { class: 'hint' }, 'Claude zet nieuwe versies in Documenten › rigview › Updates. RigView installeert ze zelf: bij opstarten, of via de melding bovenin.'),
        window.rigview ? h('button', { class: 'btn sm', onclick: async () => { const ok = await window.rigview.installUpdate(); if (!ok) toast('Je hebt de nieuwste versie'); } }, 'Nu op updates controleren') : null),
    ];
  },
};

let current = null;
function closeCurrent() { current?.close(); current = null; }
function reopen(page) { closeCurrent(); openSettings(page); }

export function openSettings(page = 'algemeen') {
  const nav = h('div', { class: 'set-nav' });
  const content = h('div', { class: 'set-content' });
  const show = (p) => {
    nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
    clear(content).append(h('h3', {}, PAGES.find((x) => x[0] === p)[1]), ...pages[p]());
    content.scrollTop = 0;
  };
  nav.append(...PAGES.map(([k, name, ic]) => h('button', { 'data-p': k, onclick: () => show(k) }, icon(ic), name)));
  show(pages[page] ? page : 'algemeen');
  current = modal({ title: 'Instellingen', wide: true, body: h('div', { class: 'set-wrap' }, nav, content), actions: [{ label: 'Sluiten', primary: true }] });
  current.el.classList.add('settings-modal');
}
