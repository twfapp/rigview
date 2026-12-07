// App-voorkeuren per Mac (los van het ontwerpbestand): thema, vensterindeling, aanzichten, koppelingen.
import { emit } from './store.js';

const KEY = 'rigview:prefs';

export const DEFAULT_PREFS = {
  theme: 'graphite',
  accent: '',            // leeg = accent van het thema
  uiScale: 1,            // 0.9 – 1.2
  layout: {
    lib: 'left',         // left | right | hidden   (Bibliotheek + Scène)
    props: 'right',      // left | right | hidden   (Eigenschappen)
    dock: 'bottom',      // bottom | hidden         (Patch, Programmer, DMX, Netwerk)
    leftW: 260, rightW: 330, dockH: 260,
  },
  views: {
    layout: '1',         // 1 | 2h | 2v | 3 | 4
    cells: ['persp', 'top', 'front', 'side'],
  },
  sources: { ofl: true, gdtfShare: true },
};

function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
  }
  return out;
}

let prefs = (() => {
  try { return merge(DEFAULT_PREFS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return merge(DEFAULT_PREFS, {}); }
})();

export function getPrefs() { return prefs; }

// setPref('layout.lib', 'right')
export function setPref(path, value) {
  const keys = path.split('.');
  let o = prefs;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {}
  emit('prefs', { path, value });
}

export function resetPrefs(section) {
  prefs = section ? { ...prefs, [section]: JSON.parse(JSON.stringify(DEFAULT_PREFS[section])) } : JSON.parse(JSON.stringify(DEFAULT_PREFS));
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {}
  emit('prefs', { path: section || '*' });
}
