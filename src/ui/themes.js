// RigView – thema's (kleuren van de interface). Elk thema zet CSS-variabelen op :root.
import { on } from '../core/store.js';
import { getPrefs } from '../core/prefs.js';

export const THEMES = {
  magicvis: {
    input: '#1b1c1f',
    name: 'Visualizer (grijs + geel)',
    vars: { bg: '#18191c', panel: '#242529', 'panel-2': '#2c2e33', 'panel-3': '#373a40', line: '#3a3d43', 'line-2': '#4a4e56', text: '#eceef1', 'text-2': '#b6bbc4', 'text-3': '#858b95', accent: '#f5c518', 'accent-2': '#ffd95a', 'accent-ink': '#1a1500' },
  },
  studio: {
    input: '#17181b',
    name: 'Studio (grijs + blauw)',
    vars: { bg: '#151619', panel: '#202226', 'panel-2': '#272a2f', 'panel-3': '#31353b', line: '#34383f', 'line-2': '#444952', text: '#e9ecf1', 'text-2': '#aab1bd', 'text-3': '#7b8390', accent: '#3d9bff', 'accent-2': '#7dbcff', 'accent-ink': '#ffffff' },
  },
  graphite: {
    input: '#0d1015',
    name: 'Grafiet (donkerblauw + oranje)',
    vars: { bg: '#0b0d11', panel: '#12151b', 'panel-2': '#171b22', 'panel-3': '#1e232c', line: '#262c37', 'line-2': '#323a48', text: '#e7eaf0', 'text-2': '#a3abb9', 'text-3': '#6b7484', accent: '#ffb020', 'accent-2': '#ffcb6b', 'accent-ink': '#1a1203' },
  },
  hog: {
    input: '#050505',
    name: 'Console (zwart + amber)',
    vars: { bg: '#000000', panel: '#0a0a0a', 'panel-2': '#111111', 'panel-3': '#1a1a1a', line: '#242424', 'line-2': '#333333', text: '#f2f2f2', 'text-2': '#b0b0b0', 'text-3': '#707070', accent: '#ff9d00', 'accent-2': '#ffbd4d', 'accent-ink': '#140b00' },
  },
  midnight: {
    input: '#0a1020',
    name: 'Middernacht (blauw)',
    vars: { bg: '#070b16', panel: '#0d1424', 'panel-2': '#111a2e', 'panel-3': '#18233b', line: '#1f2c47', 'line-2': '#2b3b5e', text: '#e5ecfb', 'text-2': '#9fb0d0', 'text-3': '#64769a', accent: '#4da3ff', 'accent-2': '#8cc4ff', 'accent-ink': '#04111f' },
  },
  forest: {
    input: '#0b120f',
    name: 'Bos (groen)',
    vars: { bg: '#080d0b', panel: '#0f1613', 'panel-2': '#141d19', 'panel-3': '#1b2621', line: '#23312a', 'line-2': '#2f4238', text: '#e6f0ea', 'text-2': '#a2b8ab', 'text-3': '#6a8174', accent: '#3ddc84', 'accent-2': '#7ff0b0', 'accent-ink': '#03140a' },
  },
  light: {
    input: '#ffffff',
    name: 'Licht (overdag)',
    vars: { bg: '#e9ebef', panel: '#f7f8fa', 'panel-2': '#eef0f3', 'panel-3': '#e3e6eb', line: '#d5d9e0', 'line-2': '#c3c9d2', text: '#16191f', 'text-2': '#4a5260', 'text-3': '#7a8392', accent: '#e08600', 'accent-2': '#f0a43a', 'accent-ink': '#ffffff' },
  },
  contrast: {
    input: '#000000',
    name: 'Hoog contrast',
    vars: { bg: '#000000', panel: '#000000', 'panel-2': '#0a0a0a', 'panel-3': '#161616', line: '#5a5a5a', 'line-2': '#8a8a8a', text: '#ffffff', 'text-2': '#e6e6e6', 'text-3': '#bdbdbd', accent: '#ffe600', 'accent-2': '#fff27a', 'accent-ink': '#000000' },
  },
};

export function applyTheme() {
  const p = getPrefs();
  const t = THEMES[p.theme] || THEMES.magicvis;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(`--${k}`, v);
  root.style.setProperty('--input', t.input || '#0d1015');
  if (p.accent) { root.style.setProperty('--accent', p.accent); root.style.setProperty('--accent-2', p.accent); }
  root.dataset.theme = p.theme;
  // interface groter/kleiner: in de Mac-app via de zoomfactor (veilig voor de 3D-muisposities)
  window.rigview?.setZoom?.(p.uiScale || 1);
}

export function initThemes() {
  applyTheme();
  on('prefs', ({ path }) => { if (path === '*' || /^(theme|accent|uiScale)/.test(path)) applyTheme(); });
}
