// Netwerkinstellingen doorgeven aan de Mac-app (Art-Net / sACN-ontvanger).
import { state, fixtures } from './store.js';

export function patchedUniverses() {
  return [...new Set(fixtures().map((f) => f.universe).filter(Boolean))];
}

export function applyNetwork() {
  if (!window.rigview) return;
  const s = state.doc.settings;
  window.rigview.configureDmx({ artnet: s.artnetEnabled, sacn: s.sacnEnabled, iface: s.iface, sacnUniverses: patchedUniverses() });
}
