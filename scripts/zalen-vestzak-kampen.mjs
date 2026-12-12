// Bouwt het Vestzaktheater (Stadsgehoorzaal Kampen) als RigView-bestand.
// Maten en lampen: technische lijsten + foto's/zaalvideo (geschat), akkoord Floris 12-12-2026.
import fs from 'node:fs';

const out = process.argv[2];
let n = 0;
const id = (p) => `${p}vz${(n++).toString(36).padStart(4, '0')}`;
const O = [];
const add = (type, props) => { const o = { id: id(type === 'fixture' ? 'f' : 'o'), position: [0, 0, 0], rotation: [0, 0, 0], type, ...props }; O.push(o); return o; };

const BLACK = '#0d0d10';
// ---------- Zaal ----------
// Eén zwarte box: vlakke vloer, speelvlak 6,50 x 4,50 m, geen toneeltoren/backstage/afstopping.
// Langs alle randen alleen zwarte gordijnen. Voorrand speelvlak = z 0, publiek in +z.
const H = 4.6;            // plafond iets boven de gridbuizen (4,00 m)
const W = 8.0;            // zaalbreedte tussen de gordijnen
const ZB = -4.6, ZE = 9.6; // gordijn achter het speelvlak / achterwand (regie)
add('floor', { name: 'Zaalvloer', width: W, depth: ZE - ZB, position: [0, 0, (ZB + ZE) / 2], color: '#18181b', locked: true });
add('stage', { name: 'Speelvlak (balletvloer)', position: [0, 0, -2.25], width: 6.5, depth: 4.5, height: 0.02, color: '#101012', locked: true });
add('wall', { name: 'Zwart gordijn achter', position: [0, 0, ZB], width: W, height: H, thickness: 0.05, color: BLACK, locked: true });
add('wall', { name: 'Zwart gordijn links', position: [-W / 2, 0, (ZB + ZE) / 2], rotation: [0, 90, 0], width: ZE - ZB, height: H, thickness: 0.05, color: BLACK, locked: true });
add('wall', { name: 'Zwart gordijn rechts', position: [W / 2, 0, (ZB + ZE) / 2], rotation: [0, -90, 0], width: ZE - ZB, height: H, thickness: 0.05, color: BLACK, locked: true });
add('wall', { name: 'Achterwand (regie)', position: [0, 0, ZE], rotation: [0, 180, 0], width: W, height: H, thickness: 0.1, color: '#2a2a2e', locked: true });
// Tribune: 120 stoelen = 10 rijen x 12 (6 links + 6 rechts van de trap), zie tribunefoto
add('seating', { name: 'Tribune (120 stoelen)', position: [0, 0, 0.8], width: 7.6, rows: 10, rowDepth: 0.85, rise: 0.26, seatWidth: 0.55, aisle: 1.0, color: '#7a1c24', locked: true });

// ---------- Grid (buizen op 4,00 m) ----------
const pipe = (name, pos, len, rot = [0, 0, 0]) => add('pipe', { name, position: pos, rotation: rot, length: len, diameter: 0.048, locked: true });
const roeden = [-4.0, -3.2, -2.4, -1.6, -0.8, 0.0].map((z, i) => pipe(`Roede ${i + 1}`, [0, 4.0, z], 7.0));
const foh = pipe('Frontbuis (boven tribune)', [0, 4.0, 3.0], 7.6);
const zijL = pipe('Zijbuis links', [-3.6, 3.6, -1.75], 5.0, [0, 90, 0]);
const zijR = pipe('Zijbuis rechts', [3.6, 3.6, -1.75], 5.0, [0, 90, 0]);

// ---------- Lampen ----------
// Nummers en soorten volgens de MA-patch van het theater (foto Floris 12-12-2026):
// 101-106 Front (profiel), 191-194 Zaal, 201-206 Tegen, 301-306 Fresnel, 307-309 Profiel. Alles in kleur (RGB + amber + lime).
// Losse techniek (Floris): 4x CLF Hercules (401-404) en 4x Prolights PixieWashXB (501-504).
const T = {
  profiel: 'gdtf-DF56BDDB-E119-4D7D-8829-B026D17AF1AB-12ch',   // Prolights EclProfile TWC 36° · 12ch (kleur)
  fresnel: 'gdtf-6EDEB3B8-2719-40C1-8AD9-EB2E78FEBDF6-12ch',   // Prolights EclFresnel JTW · 12ch (kleur)
  hercules: 'gdtf-61D1809E-D3CA-47C9-9409-218EBBE78C87-12_channel', // CLF Lighting Hercules · 12 channel
  pixie: 'gdtf-07E5F2A8-AB02-45EF-A407-2D6754BBC3B4-13ch',     // Prolights PixieWashXB · 13ch
};
const CH = { profiel: 12, fresnel: 12, hercules: 12, pixie: 13 };
let addr = 1;
const fx = (parent, x, kind, fid, name, extra = {}) => {
  const f = add('fixture', { name, parent: parent.id, typeId: T[kind], fid, universe: 1, address: addr, hang: true, position: [x, -0.024, 0], ...extra });
  addr += CH[kind];
  return f;
};
// Speelplekken (kan Floris later verschuiven): piano links, zang+gitaar midden, bas rechts
const P = { piano: [-2.0, 1.3, -2.2], zang: [0, 1.5, -1.6], bas: [2.0, 1.5, -2.2] };
const warm = { intensity: 0.85, color: '#fff1dc' };

// 101-106 Front: 6x EclProfile op de frontbuis, kruisend (2 per muzikant)
const front = [[-3.4, P.bas], [-2.8, P.zang], [-2.2, P.piano], [2.2, P.bas], [2.8, P.zang], [3.4, P.piano]];
front.forEach(([x, doel], i) => fx(foh, x, 'profiel', 101 + i, `Front ${i < 3 ? 'L' : 'R'}${(i % 3) + 1}`, { focus: doel, preview: warm }));

// 201-206 Tegen: 3x EclFresnel per zijbuis (layout MA: 3 links, 3 rechts). Buis draait 90°: lokaal x = -(wereld z + 1.75)
[[zijL, -1, 201], [zijR, 1, 204]].forEach(([p, s, f0]) => [-0.4, -1.75, -3.1].forEach((z, i) =>
  fx(p, -(z + 1.75), 'fresnel', f0 + i, `Tegen ${s < 0 ? 'L' : 'R'}${i + 1}`, { focus: [-s * 0.8, 1.0, z + 1.2], preview: { intensity: 0.7, color: '#ff5a1e' } })));

// 301-306 Fresnel: 6x EclFresnel als bovenlicht/wash (plek GESCHAT: 3 op roede 2, 3 op roede 5)
[[roeden[1], 301, -3.2], [roeden[4], 304, -0.8]].forEach(([p, f0, z]) => [-2.0, 0, 2.0].forEach((x, i) =>
  fx(p, x, 'fresnel', f0 + i, `Fresnel ${f0 - 300 + i}`, { focus: [x, 0, z + (z < -2 ? 1.0 : -1.0)], preview: { intensity: 0.5, color: '#fff1dc' } })));

// 307-309 Profiel: 3x EclProfile als specials op de muzikanten (plek GESCHAT: roede 6)
[[-2.0, P.piano], [0, P.zang], [2.0, P.bas]].forEach(([x, doel], i) => fx(roeden[5], x, 'profiel', 307 + i, `Profiel ${7 + i}`, { focus: doel, preview: { intensity: 0.6, color: '#fff1dc' } }));

// 401-404 Toplicht: CLF Hercules op roede 3 (losse techniek)
[-2.1, -0.7, 0.7, 2.1].forEach((x, i) => fx(roeden[2], x, 'hercules', 401 + i, `Top ${i + 1}`, { focus: [x, 0, -2.2], preview: { intensity: 0.6, color: '#7a3cff' } }));

// 501-504 Beweging: Prolights PixieWashXB achter op roede 1 (losse techniek)
[-2.4, -0.8, 0.8, 2.4].forEach((x, i) => fx(roeden[0], x, 'pixie', 501 + i, `Pixie ${i + 1}`, { preview: { intensity: 0.8, color: '#ff3a8a', tilt: -35, pan: x < 0 ? 20 : -20, zoom: 0.3 } }));

// 191-194 Zaallicht: 12 downlights, 4 rijen x 3 boven de tribune. Elke rij = 1 kanaal (MA: Zaal 1-4). Universe 2.
// De 3 lampen van een rij delen fixturenummer en adres (parallel).
[2.0, 4.0, 6.0, 8.0].forEach((z, i) => [-2.4, 0, 2.4].forEach((x, j) =>
  add('fixture', { name: `Zaal ${i + 1}${'abc'[j]}`, parent: null, typeId: 'gen-house-led', fid: 191 + i, universe: 2, address: i + 1, hang: true, position: [x, H - 0.15, z], preview: { intensity: 0 } })));

const doc = {
  app: 'RigView', version: 1, name: 'Vestzaktheater Kampen',
  settings: { haze: 0.35, ambient: 0.05, bloom: 0.8, quality: 'low', shadows: true, labels: true, designLight: true, snap: true, snapMove: 0.05, snapRotate: 15, floorGrid: false, viewMode: 'stage', dimensions: true, focusLines: true },
  objects: O, customTypes: [], notes: [],
};
fs.writeFileSync(out, JSON.stringify(doc, null, 1));
console.log('ok', O.length, 'objecten,', O.filter((o) => o.type === 'fixture').length, 'lampen, laatste adres', addr - 1);
