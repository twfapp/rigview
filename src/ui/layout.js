// RigView – vensterindeling: welke panelen waar staan, hoe breed/hoog, en de sleepranden.
import { on } from '../core/store.js';
import { getPrefs, setPref } from '../core/prefs.js';
import { layoutDocks, PANEL_DEFAULTS } from './docks.js';

const $ = (id) => document.getElementById(id);

export function applyLayout() {
  layoutDocks();
  // splitters altijd als laatste kind, zodat ze bovenop liggen
  $('sideL').append(splitL); $('sideR').append(splitR); $('bottom').append(splitB);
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

// Kant-en-klare indelingen (welk venster waar staat + aanzichten)
const P = (over) => ({ ...PANEL_DEFAULTS, ...over });
export const LAYOUT_PRESETS = {
  standaard: { name: 'Standaard', place: P({}), active: { left: 'lib', right: 'props', bottom: 'patch' }, views: '1' },
  capture: { name: 'Ontwerpen (Capture-stijl)', place: P({ scene: 'right', props: 'right' }), active: { left: 'lib', right: 'props', bottom: 'patch' }, views: '1' },
  bouwen: { name: 'Bouwen (3D + plot)', place: P({ patch: 'hidden', universe: 'hidden', prog: 'hidden', dmx: 'hidden', net: 'hidden' }), active: { left: 'lib', right: 'props' }, views: '2h', cells: ['persp', 'top', 'front', 'side'] },
  patchen: { name: 'Patchen', place: P({ lib: 'left', scene: 'left', universe: 'right', props: 'right' }), active: { left: 'scene', right: 'universe', bottom: 'patch' }, views: '1' },
  programmeren: { name: 'Show / programmeren', place: P({ lib: 'hidden', scene: 'hidden', patch: 'bottom', prog: 'bottom' }), active: { right: 'props', bottom: 'prog' }, views: '1' },
  vier: { name: 'Vier aanzichten', place: P({ patch: 'hidden', universe: 'hidden', prog: 'hidden', dmx: 'hidden', net: 'hidden' }), active: { left: 'lib', right: 'props' }, views: '4', cells: ['persp', 'top', 'front', 'side'] },
  alleen3d: { name: 'Alleen 3D', place: Object.fromEntries(Object.keys(PANEL_DEFAULTS).map((k) => [k, 'hidden'])), active: {}, views: '1' },
};

export function applyPreset(key) {
  const p = LAYOUT_PRESETS[key];
  if (!p) return;
  setPref('layout.place', { ...p.place });
  setPref('layout.active', { ...getPrefs().layout.active, ...p.active });
  setPref('views.layout', p.views);
  if (p.cells) setPref('views.cells', p.cells);
}
