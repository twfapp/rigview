// RigView – Zaal bouwen zonder tekening: een paar maten invullen en RigView zet zijwanden, achterwand,
// tribune (oplopende stoelrijen) en eventueel een balkon neer, vóór het toneel (naar de zaal = +z).
// Opnieuw bouwen vervangt de vorige zaal (objecten met venue: true).
import { state, addObjects, removeObjects, select, commit, nextFid, findFreeAddress, fixtures, getType } from '../../core/store.js';
import { h, modal, toast, numInput } from '../../ui/dom.js';

const DEF = { width: 20, depth: 22, ceiling: 10, firstRow: 3, rows: 16, rise: 0.15, rowDepth: 0.9, aisle: 1.2, balcony: false, balconyHeight: 4.5, balconyRows: 5, balconyAt: 14, ceilingOn: false,
  house: true, houseType: 'gen-house-led', houseRows: 3, houseCols: 4, stripBalcony: true, stripWalls: false, stripType: 'gen-strip-rgbw', universe: 0 };

export function venueDialog() {
  const old = state.doc.venue || {};
  const v = { ...DEF, ...old };
  const row = (label, key, opts = {}) => h('div', { class: 'row' }, h('label', {}, label), numInput({ value: v[key], decimals: opts.dec ?? 2, step: opts.step ?? 0.1, min: opts.min ?? 0, onChange: (x) => (v[key] = x) }), opts.unit ? h('span', { class: 'hint' }, opts.unit) : null);
  const sel = (label, key, opts) => h('div', { class: 'row' }, h('label', {}, label), h('select', { class: 'inp', onchange: (e) => (v[key] = e.target.value) }, ...opts.map(([val, txt]) => h('option', { value: val, selected: v[key] === val }, txt))));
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
      row('Rijen op het balkon', 'balconyRows', { dec: 0, step: 1, min: 1 }),
      h('h5', {}, 'Zaallicht'),
      chk('Downlights in het plafond', 'house'),
      sel('Soort', 'houseType', [['gen-house-led', 'LED-downlight (1 kan.)'], ['gen-house-led-tw', 'LED warm/koud (2 kan.)'], ['gen-house-halogen', 'Halogeen 500 W (1 kan.)'], ['gen-house-pendel', 'Pendellamp (1 kan.)']]),
      row('Rijen (diepte)', 'houseRows', { dec: 0, step: 1, min: 1 }),
      row('Lampen per rij', 'houseCols', { dec: 0, step: 1, min: 1 }),
      chk('LED-strip onder de balkonrand', 'stripBalcony'),
      chk('LED-strips langs de zijwanden (bij het plafond)', 'stripWalls'),
      sel('Soort LED-strip', 'stripType', [['gen-strip-rgbw', 'RGBW (4 kan.)'], ['gen-strip-drgbw', 'Dimmer + RGBW (5 kan.)'], ['gen-strip-rgb', 'RGB (3 kan.)'], ['gen-strip-tw', 'Dimmer + kleurtemp. (2 kan.)'], ['gen-strip-w', 'Wit (1 kan.)']]),
      row('Universe zaallicht', 'universe', { dec: 0, step: 1, min: 0, unit: '0 = eerste vrije universe' }),
      h('p', { class: 'hint' }, 'Het zaallicht wordt meteen gepatcht (achter elkaar, vanaf het eerste vrije adres). Opnieuw bouwen vervangt ook het zaallicht.')),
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
    n.push({ type: 'box', name: 'Zaal · balkon', position: [sx, v.balconyHeight - 0.5, front + v.balconyAt + bd / 2], width: W - 0.4, height: 0.5, depth: bd, color: '#2e2b29', ...base });
    n.push({ type: 'box', name: 'Zaal · balkonrand', position: [sx, v.balconyHeight, front + v.balconyAt + 0.05], width: W - 0.4, height: 1.0, depth: 0.1, color: '#3d2a26', ...base });
    n.push({ type: 'seating', name: 'Zaal · balkonstoelen', position: [sx, v.balconyHeight, front + v.balconyAt + 0.4], width: W - 1.4, rows: Math.round(v.balconyRows), rowDepth: v.rowDepth, rise: 0.3, seatWidth: 0.55, aisle: 0, color: '#5a1f24', ...base });
  }
  // zaallicht: downlights in een raster boven de zaal, LED-strips onder het balkon / langs de wanden
  const lights = [];
  if (v.house && getType(v.houseType)) {
    const R = Math.max(1, Math.round(v.houseRows)), C = Math.max(1, Math.round(v.houseCols));
    const y = v.ceiling - (v.houseType === 'gen-house-pendel' ? 1.2 : 0.15);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const z = front + 1.5 + (v.depth - 3) * (R === 1 ? 0.5 : r / (R - 1));
      const x = sx - W / 2 + W * (c + 0.5) / C;
      lights.push({ typeId: v.houseType, name: `Zaallicht ${lights.length + 1}`, position: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)], hang: true });
    }
  }
  if (getType(v.stripType)) {
    if (v.balcony && v.stripBalcony) lights.push({ typeId: v.stripType, name: 'Zaal · strip balkonrand', position: [sx, +(v.balconyHeight - 0.52).toFixed(2), +(front + v.balconyAt + 0.15).toFixed(2)], hang: true, length: +(W - 0.6).toFixed(2) });
    if (v.stripWalls) for (const sgn of [-1, 1]) lights.push({ typeId: v.stripType, name: `Zaal · strip wand ${sgn < 0 ? 'links' : 'rechts'}`, position: [+(sx + sgn * (W / 2 - 0.15)).toFixed(2), +(v.ceiling - 0.4).toFixed(2), +(front + v.depth / 2).toFixed(2)], rotation: [0, 90, 0], hang: false, length: +(v.depth - 0.4).toFixed(2) });
  }
  if (lights.length) {
    const need = lights.reduce((a, l) => a + getType(l.typeId).channels.length, 0);
    const used = fixtures().filter((f) => !f.venue).map((f) => f.universe).filter(Boolean);
    let u = v.universe > 0 ? Math.round(v.universe) : (used.length ? Math.max(...used) + 1 : 1);
    let a = null;
    for (; u < 64000 && a == null; u++) a = findFreeAddress(u, need, 1);
    u--;
    if (a == null) { a = 0; toast('Zaallicht: geen vrije ruimte op één universe; niet gepatcht.', 4000); }
    let fid = nextFid();
    for (const l of lights) {
      n.push({ type: 'fixture', fid: fid++, universe: a ? u : null, address: a || null, venue: true, ...l });
      if (a) a += getType(l.typeId).channels.length;
    }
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
  toast(`Zaal gebouwd${prev.length ? ' (vorige vervangen)' : ''}${lights.length ? ` met ${lights.length} zaallampen op universe ${n.find((o) => o.type === 'fixture')?.universe}` : ''}. Tip: Kijkpositie → Kijken vanaf een stoel.`, 5000);
}
