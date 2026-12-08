// RigView – Zaal bouwen zonder tekening: een paar maten invullen en RigView zet zijwanden, achterwand,
// tribune (oplopende stoelrijen) en eventueel een balkon neer, vóór het toneel (naar de zaal = +z).
// Opnieuw bouwen vervangt de vorige zaal (objecten met venue: true).
import { state, addObjects, removeObjects, select, commit } from '../../core/store.js';
import { h, modal, toast, numInput } from '../../ui/dom.js';

const DEF = { width: 20, depth: 22, ceiling: 10, firstRow: 3, rows: 16, rise: 0.15, rowDepth: 0.9, aisle: 1.2, balcony: false, balconyHeight: 4.5, balconyRows: 5, balconyAt: 14, ceilingOn: false };

export function venueDialog() {
  const old = state.doc.venue || {};
  const v = { ...DEF, ...old };
  const row = (label, key, opts = {}) => h('div', { class: 'row' }, h('label', {}, label), numInput({ value: v[key], decimals: opts.dec ?? 2, step: opts.step ?? 0.1, min: opts.min ?? 0, onChange: (x) => (v[key] = x) }), opts.unit ? h('span', { class: 'hint' }, opts.unit) : null);
  const chk = (label, key) => { const i = h('input', { type: 'checkbox', checked: !!v[key], onchange: (e) => (v[key] = e.target.checked) }); return h('label', { class: 'check' }, i, label); };
  modal({
    title: 'Zaal bouwen',
    body: h('div', { class: 'venue-form' },
      h('p', { class: 'hint' }, 'Vul de maten van de zaal in (schatten mag, je kunt het later aanpassen). De zaal komt vóór het toneel. Daarna kun je een foto van de zaal als achtergrond gebruiken en kijken vanaf een stoel.'),
      h('h5', {}, 'Zaal'),
      row('Breedte', 'width', { unit: 'm' }),
      row('Diepte vanaf voorrand toneel', 'depth', { unit: 'm' }),
      row('Hoogte tot plafond', 'ceiling', { unit: 'm' }),
      chk('Plafond tekenen', 'ceilingOn'),
      h('h5', {}, 'Stoelen / tribune'),
      row('Eerste rij vanaf voorrand', 'firstRow', { unit: 'm' }),
      row('Aantal rijen', 'rows', { dec: 0, step: 1, min: 0 }),
      row('Stijging per rij', 'rise', { unit: 'm (0 = vlakke vloer)', step: 0.01 }),
      row('Rijdiepte', 'rowDepth', { unit: 'm', step: 0.05 }),
      row('Gangpad in het midden', 'aisle', { unit: 'm' }),
      h('h5', {}, 'Balkon'),
      chk('Er is een balkon', 'balcony'),
      row('Hoogte balkonvloer', 'balconyHeight', { unit: 'm' }),
      row('Balkon begint op', 'balconyAt', { unit: 'm vanaf voorrand' }),
      row('Rijen op het balkon', 'balconyRows', { dec: 0, step: 1, min: 1 })),
    actions: [{ label: 'Annuleren' }, { label: old.width ? 'Zaal opnieuw bouwen' : 'Zaal bouwen', primary: true, onClick: () => build(v) }],
  });
}

function build(v) {
  const objs = state.doc.objects;
  const stage = objs.find((o) => o.type === 'stage');
  const sx = stage ? stage.position[0] : 0;
  const front = stage ? stage.position[2] + (stage.depth || 0) / 2 : 0;
  const back = front + v.depth;
  // vorige zaal weg
  const prev = objs.filter((o) => o.venue).map((o) => o.id);
  if (prev.length) removeObjects(prev, { record: false });
  const W = v.width, n = [];
  const base = { venue: true, locked: true };
  const wallCol = '#3a3734';
  // zijwanden (van achter het toneel tot de achterwand), achterwand
  const sideStart = stage ? stage.position[2] - (stage.depth || 0) / 2 : front - 8;
  const sideLen = back - sideStart;
  n.push({ type: 'wall', name: 'Zaal · wand links', position: [sx - W / 2, 0, sideStart + sideLen / 2], rotation: [0, 90, 0], width: sideLen, height: v.ceiling, thickness: 0.2, color: wallCol, ...base });
  n.push({ type: 'wall', name: 'Zaal · wand rechts', position: [sx + W / 2, 0, sideStart + sideLen / 2], rotation: [0, -90, 0], width: sideLen, height: v.ceiling, thickness: 0.2, color: wallCol, ...base });
  n.push({ type: 'wall', name: 'Zaal · achterwand', position: [sx, 0, back], rotation: [0, 180, 0], width: W, height: v.ceiling, thickness: 0.2, color: wallCol, ...base });
  if (v.ceilingOn) n.push({ type: 'box', name: 'Zaal · plafond', position: [sx, v.ceiling, sideStart + sideLen / 2], width: W, height: 0.1, depth: sideLen, color: '#2a2826', ...base });
  // tribune
  if (v.rows > 0) n.push({ type: 'seating', name: 'Zaal · stoelen', position: [sx, 0, front + v.firstRow], width: Math.max(2, W - 1), rows: Math.round(v.rows), rowDepth: v.rowDepth, rise: v.rise, seatWidth: 0.55, aisle: v.aisle, color: '#5a1f24', ...base });
  // balkon
  if (v.balcony) {
    const bd = v.balconyRows * v.rowDepth + 0.6;
    n.push({ type: 'box', name: 'Zaal · balkon', position: [sx, v.balconyHeight - 0.5, v.balconyAt + bd / 2], width: W - 0.4, height: 0.5, depth: bd, color: '#2e2b29', ...base });
    n.push({ type: 'box', name: 'Zaal · balkonrand', position: [sx, v.balconyHeight, v.balconyAt + 0.05], width: W - 0.4, height: 1.0, depth: 0.1, color: '#3d2a26', ...base });
    n.push({ type: 'seating', name: 'Zaal · balkonstoelen', position: [sx, v.balconyHeight, v.balconyAt + 0.4], width: W - 1.4, rows: Math.round(v.balconyRows), rowDepth: v.rowDepth, rise: 0.3, seatWidth: 0.55, aisle: 0, color: '#5a1f24', ...base });
  }
  addObjects(n, { record: false });
  state.doc.venue = { ...v };
  commit('Zaal gebouwd');
  select([]);
  // meteen kijken vanaf achter in de zaal (midden, ooghoogte op de laatste rij)
  const lastRowZ = front + v.firstRow + Math.max(0, Math.round(v.rows) - 1) * v.rowDepth + v.rowDepth / 2;
  const eyeY = Math.max(0, Math.round(v.rows) - 1) * v.rise + 1.15;
  const st = stage ? [stage.position[0], (stage.position[1] || 0) + (stage.height || 0) + 1.6, stage.position[2]] : [sx, 1.6, front - 3];
  import('../viewpoints.js').then((m) => m.goTo({ id: null, name: 'Achter in de zaal', pos: [sx, eyeY, Math.min(back - 0.6, lastRowZ)], target: st, fov: 50 }));
  toast(`Zaal gebouwd${prev.length ? ' (vorige vervangen)' : ''}. Tip: Kijkpositie → Kijken vanaf een stoel.`, 4500);
}
