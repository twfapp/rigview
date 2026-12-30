// Netwerkinstellingen doorgeven aan de Mac-app (Art-Net / sACN-ontvanger).
import { state, fixtures } from './store.js';
import { h } from '../ui/dom.js';

export function patchedUniverses() {
  return [...new Set(fixtures().map((f) => f.universe).filter(Boolean))];
}

export function applyNetwork() {
  if (!window.rigview) return;
  const s = state.doc.settings;
  window.rigview.configureDmx({ artnet: s.artnetEnabled, sacn: s.sacnEnabled, iface: s.iface, sacnUniverses: patchedUniverses() });
}

// Keuzelijst netwerkkaart: bovenaan 'Automatisch' (met de kaart van dit moment)
export function ifaceOptions(ifs, current) {
  const list = ifs.some((i) => i.address === current) ? current : '0.0.0.0'; // kaart bestaat niet meer: automatisch
  return ifs.map((i) => h('option', { value: i.address, selected: i.address === list },
    i.address === '0.0.0.0' ? `Automatisch${i.now ? ` (nu ${i.now.name} · ${i.now.address})` : ''}` : `${i.name} · ${i.address}`));
}
