// RigView – de complete GDTF Share-lijst, doorzoekbaar in de bibliotheek.
// De lijst wordt één keer per dag opgehaald met jouw login; een fixture zelf wordt pas
// gedownload als je hem gebruikt (dubbelklik of slepen).
import { emit } from './store.js';
import * as src from '../io/sources.js';

let items = null;
let state = 'idle'; // idle | loading | ready | login | error
let error = '';

export const gsIndex = () => items;
export const gsIndexState = () => ({ state, error, count: items?.length || 0 });

export async function loadGsIndex(force = false) {
  if (!src.hasGdtfShare()) { state = 'unavailable'; return null; }
  if (state === 'loading') return null;
  if (items && !force) return items;
  try {
    const st = await src.gsStatus();
    if (!st.saved) { state = 'login'; emit('library'); return null; }
    state = 'loading'; emit('library');
    items = await src.gsList(force);
    state = 'ready';
  } catch (e) { state = 'error'; error = e.message; }
  emit('library');
  return items;
}
