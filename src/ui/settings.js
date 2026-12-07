// RigView – Instellingenvenster: weergave, ontwerp, bewerken en netwerk op één plek.
import { h, modal } from './dom.js';
import { state, setSetting } from '../core/store.js';
import { applyNetwork } from '../core/network.js';

function gpuLabel() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch (e) { return 'onbekend'; }
}

export async function openSettings() {
  const s = state.doc.settings;

  const slider = (label, key, min, max, step, fmt) => {
    const out = h('output', {}, fmt(s[key]));
    const r = h('input', { type: 'range', min, max, step, value: s[key] });
    r.addEventListener('input', () => { out.textContent = fmt(+r.value); setSetting(key, +r.value); });
    return h('div', { class: 'set-row' }, h('label', {}, label), r, out);
  };
  const toggle = (label, key, hint, after) => h('div', { class: 'set-row' }, h('label', {}, label),
    h('label', { class: 'check wide' }, h('input', { type: 'checkbox', checked: s[key] !== false, onchange: (e) => { setSetting(key, e.target.checked); after && after(); } }), hint || 'Aan'));
  const select = (label, key, opts, after) => h('div', { class: 'set-row' }, h('label', {}, label),
    h('select', { class: 'inp wide', onchange: (e) => { setSetting(key, e.target.value); after && after(); } }, ...opts.map(([v, t]) => h('option', { value: v, selected: s[key] === v }, t))));
  const number = (label, key, unit, step) => {
    const i = h('input', { class: 'inp', type: 'number', step, value: s[key], style: { width: '100%' } });
    i.addEventListener('keydown', (e) => e.stopPropagation());
    i.addEventListener('change', () => { const v = Number(i.value); if (v > 0) setSetting(key, v); });
    return h('div', { class: 'set-row' }, h('label', {}, label), i, h('span', { class: 'hint' }, unit));
  };
  const pct = (v) => `${Math.round(v * 100)}%`;

  let ifs = [{ name: 'Alle netwerkkaarten', address: '0.0.0.0' }];
  if (window.rigview) { try { ifs = await window.rigview.interfaces(); } catch (e) {} }

  const body = h('div', { class: 'set-grid' },
    h('div', {},
      h('div', { class: 'set-sec' }, h('h5', {}, 'Weergave'),
        select('Stand', 'viewMode', [['stage', 'Stage – licht, haze en bundels'], ['build', 'Bouwen – droog, met maten']]),
        slider('Haze', 'haze', 0, 1, 0.01, pct),
        slider('Werklicht', 'ambient', 0, 0.5, 0.005, (v) => pct(v * 2)),
        slider('Gloed (bloom)', 'bloom', 0, 2, 0.01, pct),
        select('Kwaliteit', 'quality', [['low', 'Snel (aanrader voor Intel-Mac)'], ['medium', 'Gemiddeld'], ['high', 'Mooi (zware grafische kaart)']]),
        h('div', { class: 'hint', style: { margin: '-2px 0 8px 140px' } }, `Grafische kaart: ${gpuLabel()}`),
        toggle('Schaduwen', 'shadows', 'Schaduwen in Stage-stand'),
        toggle('Vloerraster', 'floorGrid', 'Raster van 1 m tonen'),
        toggle('Fixture-labels', 'labels', 'Nummers bij de lampen (L)')),
      h('div', { class: 'set-sec' }, h('h5', {}, 'Bouwen-stand'),
        toggle('Maten', 'dimensions', 'Lengte, hoogte en afmetingen tonen'),
        toggle('Richtlijnen', 'focusLines', 'Stippellijn naar het richtpunt'))),
    h('div', {},
      h('div', { class: 'set-sec' }, h('h5', {}, 'Ontwerp'),
        toggle('Ontwerplicht', 'designLight', 'Lampen zonder live DMX branden op hun previewstand')),
      h('div', { class: 'set-sec' }, h('h5', {}, 'Bewerken'),
        toggle('Uitlijnen', 'snap', 'Op raster uitlijnen bij verplaatsen/draaien (S)'),
        number('Stap verplaatsen', 'snapMove', 'm', 0.01),
        number('Stap draaien', 'snapRotate', '°', 1)),
      h('div', { class: 'set-sec' }, h('h5', {}, 'Netwerk (DMX-ingang)'),
        window.rigview ? null : h('p', { class: 'hint' }, 'Alleen beschikbaar in de Mac-app.'),
        toggle('Art-Net', 'artnetEnabled', 'Ontvangen op UDP 6454', applyNetwork),
        toggle('sACN', 'sacnEnabled', 'Ontvangen (E1.31 multicast)', applyNetwork),
        h('div', { class: 'set-row' }, h('label', {}, 'Netwerkkaart'),
          h('select', { class: 'inp wide', onchange: (e) => { setSetting('iface', e.target.value); applyNetwork(); } },
            ...ifs.map((i) => h('option', { value: i.address, selected: i.address === s.iface }, `${i.name} — ${i.address}`)))),
        toggle('Universe-telling', 'artnetZeroBased', 'Art-Net universe 0 = universe 1 (Hog)'))));

  modal({ title: 'Instellingen', wide: true, body, actions: [{ label: 'Sluiten', primary: true }] });
}
