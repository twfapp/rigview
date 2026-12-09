// Startontwerpen
import { emptyDoc, newId } from './store.js';

function obj(type, props) { return { id: newId(type === 'fixture' ? 'f' : 'o'), position: [0, 0, 0], rotation: [0, 0, 0], type, ...props }; }

export function blankDoc() {
  const d = emptyDoc();
  d.objects.push(obj('floor', { name: 'Zaalvloer', position: [0, 0, 0], width: 40, depth: 40, color: '#141416', locked: true }));
  return d;
}

// Demo-spot: echte lamp uit de bibliotheek, zodat je hem op de Hog met hetzelfde type kunt patchen
export const DEMO_SPOT_CATALOG = 'qlc-martin-macquantumprofile';
export const DEMO_SPOT = 'cat-qlc-martin-macquantumprofile-Basic';

export function theaterDoc() {
  const d = emptyDoc();
  d.name = 'Theater – demo';
  const O = d.objects;
  O.push(obj('floor', { name: 'Zaalvloer', width: 40, depth: 40, color: '#121214', locked: true }));
  O.push(obj('stage', { name: 'Toneel', position: [0, 0, -5], width: 14, depth: 10, height: 0.9, color: '#26262a' }));
  O.push(obj('wall', { name: 'Cyclorama', position: [0, 0.9, -9.6], width: 14, height: 7.5, thickness: 0.05, color: '#dedcd6' }));
  O.push(obj('box', { name: 'Praktikabel', position: [0, 0.9, -6.5], width: 4, height: 0.4, depth: 2, color: '#3a3b40' }));
  O.push(obj('box', { name: 'Trap', position: [0, 0.9, -5.2], width: 2, height: 0.2, depth: 0.6, color: '#3a3b40' }));
  O.push(obj('person', { name: 'Acteur', position: [-1.2, 0.9, -3.6], rotation: [0, 15, 0], height: 1.8 }));
  O.push(obj('person', { name: 'Acteur 2', position: [1.6, 1.3, -6.4], rotation: [0, -20, 0], height: 1.75 }));

  const truss = (name, z, y, len = 12) => obj('truss', { name, position: [0, y, z], width: undefined, length: len, size: 0.29, style: 'box', color: '#b9bec6' });
  const foh = truss('FOH-brug', 3.5, 7.2, 12);
  const t1 = truss('Trek 1', -2.2, 7.4);
  const t2 = truss('Trek 2', -5.0, 7.4);
  const t3 = truss('Trek 3 (cyc)', -8.4, 7.6);
  O.push(foh, t1, t2, t3);
  O.push(obj('pipe', { name: 'Cyc-grondrij', position: [0, 0.98, -9.1], length: 12, diameter: 0.048 }));

  let fid = 101, addr = 1;
  const fx = (parent, x, typeId, extra = {}) => {
    const f = obj('fixture', { name: '', parent: parent.id, typeId, fid: fid++, universe: 1, address: null, hang: true, position: [x, -0.15, 0], ...extra });
    O.push(f);
    return f;
  };
  // FOH: profielen naar het toneel
  [-4.5, -2.7, -0.9, 0.9, 2.7, 4.5].forEach((x, i) => fx(foh, x, 'gen-profile-1530', { focus: [x * 0.7, 1.0, -3.5 - (i % 2)], preview: { intensity: 0.85 } }));
  // Trek 1: wash + spots
  [-5, -3, -1, 1, 3, 5].forEach((x, i) => fx(t1, x, i % 2 ? DEMO_SPOT : 'gen-wash-14', {
    preview: i % 2 ? { intensity: 1, color: '#ffffff', tilt: -(14 + i * 2), pan: x > 0 ? 14 : -14, zoom: 0.35, gobo: i % 3 } : { intensity: 0.75, color: '#2a5bff', tilt: -10, pan: x > 0 ? 8 : -8, zoom: 0.6 },
  }));
  // Trek 2: wash
  [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5].forEach((x, i) => fx(t2, x, i % 3 === 1 ? 'gen-beam-16' : 'gen-wash-14', {
    preview: i % 3 === 1 ? { intensity: 0.9, color: '#ffb36b', tilt: 38, pan: x > 0 ? -20 : 20, zoom: 0 } : { intensity: 0.7, color: '#ff4a8d', tilt: -25, pan: 0, zoom: 0.45 },
  }));
  // Trek 3: cyc-bars naar beneden/achter
  [-5, -2.5, 0, 2.5, 5].forEach((x) => fx(t3, x, 'gen-ledbar-rgbw4', { focus: [x, 3.0, -9.6], preview: { intensity: 0.9, color: '#1f3cff' } }));
  // Cyc-grondrij
  const pipe = O.find((o) => o.name === 'Cyc-grondrij');
  [-4.5, -1.5, 1.5, 4.5].forEach((x) => fx(pipe, x, 'gen-ledbar-rgbw4', { hang: false, position: [x, 0.03, 0], focus: [x, 6.5, -9.6], preview: { intensity: 0.8, color: '#7a2bff' } }));

  // adressen
  const fixtures = O.filter((o) => o.type === 'fixture');
  const types = { 'gen-profile-1530': 1, 'gen-spot-18': 18, 'gen-wash-14': 14, 'gen-beam-16': 16, 'gen-ledbar-rgbw4': 4 };
  // de merk-spots apart en makkelijk in te toetsen: universe 1, adres 301 / 321 / 341
  let sAddr = 301;
  for (const f of fixtures.filter((o) => o.typeId === DEMO_SPOT)) { f.universe = 1; f.address = sAddr; sAddr += 20; }
  let uni = 1;
  for (const f of fixtures.filter((o) => o.typeId !== DEMO_SPOT)) {
    const n = types[f.typeId] || 1;
    if (addr + n - 1 > 512) { uni++; addr = 1; }
    f.universe = uni; f.address = addr; addr += n;
  }
  d.settings.haze = 0.5;
  return d;
}
