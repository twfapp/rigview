// RigView – vensterindeling: welke panelen waar staan, hoe breed/hoog, en de sleepranden.
import { on } from '../core/store.js';
import { getPrefs, setPref } from '../core/prefs.js';

const $ = (id) => document.getElementById(id);

export function applyLayout() {
  const L = getPrefs().layout;
  const app = $('app'), sideL = $('sideL'), sideR = $('sideR');
  const lib = $('left'), props = $('right');
  const place = (el, where) => {
    if (where === 'left') sideL.append(el);
    else if (where === 'right') sideR.append(el);
    else document.getElementById('parking').append(el);
  };
  place(lib, L.lib);
  place(props, L.props);
  // sleepranden mogen niet als 'inhoud' tellen
  const hasL = [...sideL.children].some((c) => !c.classList.contains('splitter'));
  const hasR = [...sideR.children].some((c) => !c.classList.contains('splitter'));
  sideL.style.display = hasL ? '' : 'none';
  sideR.style.display = hasR ? '' : 'none';
  app.style.setProperty('--left-w', hasL ? `${L.leftW}px` : '0px');
  app.style.setProperty('--right-w', hasR ? `${L.rightW}px` : '0px');
  app.style.setProperty('--bottom-h', `${L.dockH}px`);
  app.classList.toggle('dock-hidden', L.dock === 'hidden');
  // splitters altijd als laatste kind, zodat ze bovenop liggen
  sideL.append(splitL); sideR.append(splitR); $('bottom').append(splitB);
}

let splitL, splitR, splitB;

function makeSplitter(kind, onDrag) {
  const el = document.createElement('div');
  el.className = `splitter ${kind}`;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add('drag');
    const start = { x: e.clientX, y: e.clientY, L: { ...getPrefs().layout } };
    const move = (ev) => onDrag(ev.clientX - start.x, ev.clientY - start.y, start.L, false);
    const up = (ev) => {
      el.classList.remove('drag');
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      onDrag(ev.clientX - start.x, ev.clientY - start.y, start.L, true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  });
  return el;
}

export function initLayout() {
  // verborgen 'parkeerplaats' voor panelen die uit staan
  const park = document.createElement('div');
  park.id = 'parking'; park.style.display = 'none';
  document.body.append(park);

  const app = $('app');
  const clampW = (v) => Math.max(200, Math.min(560, Math.round(v)));
  splitL = makeSplitter('v', (dx, _dy, L0, done) => {
    const w = clampW(L0.leftW + dx);
    app.style.setProperty('--left-w', `${w}px`);
    if (done) setPref('layout.leftW', w);
  });
  splitL.style.right = '-3px';
  splitR = makeSplitter('v', (dx, _dy, L0, done) => {
    const w = clampW(L0.rightW - dx);
    app.style.setProperty('--right-w', `${w}px`);
    if (done) setPref('layout.rightW', w);
  });
  splitR.style.left = '-3px';
  splitB = makeSplitter('h', (_dx, dy, L0, done) => {
    const hgt = Math.max(120, Math.min(window.innerHeight * 0.7, Math.round(L0.dockH - dy)));
    app.style.setProperty('--bottom-h', `${hgt}px`);
    if (done) setPref('layout.dockH', hgt);
  });
  splitB.style.top = '-3px';

  applyLayout();
  on('prefs', ({ path }) => { if (path === '*' || path.startsWith('layout')) applyLayout(); });
}

// Kant-en-klare indelingen
export const LAYOUT_PRESETS = {
  standaard: { name: 'Standaard', layout: { lib: 'left', props: 'right', dock: 'bottom' }, views: '1' },
  bouwen: { name: 'Bouwen (3D + plot)', layout: { lib: 'left', props: 'right', dock: 'hidden' }, views: '2h', cells: ['persp', 'top', 'front', 'side'] },
  programmeren: { name: 'Programmeren', layout: { lib: 'hidden', props: 'right', dock: 'bottom' }, views: '1' },
  vier: { name: 'Vier aanzichten', layout: { lib: 'left', props: 'right', dock: 'hidden' }, views: '4', cells: ['persp', 'top', 'front', 'side'] },
  alleen3d: { name: 'Alleen 3D', layout: { lib: 'hidden', props: 'hidden', dock: 'hidden' }, views: '1' },
  links: { name: 'Alles links', layout: { lib: 'left', props: 'left', dock: 'bottom' }, views: '1' },
};

export function applyPreset(key) {
  const p = LAYOUT_PRESETS[key];
  if (!p) return;
  for (const [k, v] of Object.entries(p.layout)) setPref(`layout.${k}`, v);
  setPref('views.layout', p.views);
  if (p.cells) setPref('views.cells', p.cells);
}
