// App-voorkeuren per Mac (los van het ontwerpbestand): thema, vensterindeling, aanzichten, koppelingen.
import { emit } from './store.js';

const KEY = 'rigview:prefs';

export const DEFAULT_PREFS = {
  theme: 'magicvis',
  accent: '',            // leeg = accent van het thema
  uiScale: 1,            // 0.9 – 1.2
  layout: {
    hideDockInBuild: true,
    place: null,         // venster → left | right | bottom | hidden (zie src/ui/docks.js)
    active: null,        // actief tabblad per kant
    leftW: 280, rightW: 330, dockH: 250,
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
  let p;
  try { p = merge(DEFAULT_PREFS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { p = merge(DEFAULT_PREFS, {}); }
  // 0.7: nieuwe vensterindeling en visualizer-look één keer als standaard zetten
  if ((p.rev || 0) < 7) { p.rev = 7; p.theme = 'magicvis'; p.layout.place = null; p.layout.active = null; p.layout.leftW = 280; p.layout.dockH = 250; }
  return p;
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
