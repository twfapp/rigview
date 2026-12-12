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
// Toneel: speelvlak 6,50 x 4,50 m, vlakke vloer (balletvloer zwart). Voorrand toneel = z 0, publiek in +z.
add('floor', { name: 'Zaalvloer', width: 11, depth: 15, position: [0, 0, 2.1], color: '#18181b', locked: true });
add('stage', { name: 'Speelvlak (balletvloer)', position: [0, 0, -2.25], width: 6.5, depth: 4.5, height: 0.02, color: '#101012', locked: true });
// Zwarte box: fond op rail, zijzwart, zwarte zaalwanden
const H = 4.6; // plafond iets boven de gridbuizen (4,00 m)
add('wall', { name: 'Fond (zwart, op rail)', position: [0, 0, -4.7], width: 10.4, height: H, thickness: 0.06, color: BLACK, locked: true });
add('wall', { name: 'Zaal · wand links', position: [-5.2, 0, 2.15], rotation: [0, 90, 0], width: 13.9, height: H, thickness: 0.1, color: BLACK, locked: true });
add('wall', { name: 'Zaal · wand rechts', position: [5.2, 0, 2.15], rotation: [0, -90, 0], width: 13.9, height: H, thickness: 0.1, color: BLACK, locked: true });
add('wall', { name: 'Zaal · achterwand (regie)', position: [0, 0, 9.1], rotation: [0, 180, 0], width: 10.4, height: H, thickness: 0.1, color: '#2a2a2e', locked: true });
// Zijzwart (poten) naast het speelvlak
for (const s of [-1, 1]) for (const z of [-0.6, -3.0]) add('wall', { name: `Zijzwart ${s < 0 ? 'links' : 'rechts'}`, position: [s * 3.95, 0, z], rotation: [0, 90, 0], width: 1.2, height: 4.0, thickness: 0.04, color: BLACK, locked: true });
// Tribune: 120 stoelen (hier 8 rijen x 16), steil oplopend, middenpad
add('seating', { name: 'Tribune (120 stoelen)', position: [0, 0, 1.0], width: 9.9, rows: 8, rowDepth: 0.9, rise: 0.28, seatWidth: 0.55, aisle: 1.0, color: '#7a1c24', locked: true });

// ---------- Grid (buizen op 4,00 m) ----------
const pipe = (name, pos, len, rot = [0, 0, 0]) => add('pipe', { name, position: pos, rotation: rot, length: len, diameter: 0.048, locked: true });
const roeden = [-4.0, -3.2, -2.4, -1.6, -0.8, 0.0].map((z, i) => pipe(`Roede ${i + 1}`, [0, 4.0, z], 7.0));
const foh = pipe('Frontbuis (boven tribune)', [0, 4.0, 3.0], 8.0);
const zijL = pipe('Zijbuis links', [-3.7, 3.6, -1.75], 5.0, [0, 90, 0]);
const zijR = pipe('Zijbuis rechts', [3.7, 3.6, -1.75], 5.0, [0, 90, 0]);

// ---------- Lampen ----------
const T = {
  profiel: 'gdtf-DF56BDDB-E119-4D7D-8829-B026D17AF1AB-1ch',    // Prolights EclProfile TWC 36° · 1ch (theater: 1 kanaal, LEE-kleur in de spot)
  fresnel: 'gdtf-6EDEB3B8-2719-40C1-8AD9-EB2E78FEBDF6-1ch',    // Prolights EclFresnel JTW · 1ch (theater: 1 kanaal, LEE-kleur in de spot)
  hercules: 'gdtf-61D1809E-D3CA-47C9-9409-218EBBE78C87-12_channel', // CLF Lighting Hercules · 12 channel
  pixie: 'gdtf-07E5F2A8-AB02-45EF-A407-2D6754BBC3B4-13ch',     // Prolights PixieWashXB · 13ch
};
const CH = { profiel: 1, fresnel: 1, hercules: 12, pixie: 13 };
let addr = 1;
const fx = (parent, x, kind, fid, name, extra = {}) => {
  const f = add('fixture', { name, parent: parent.id, typeId: T[kind], fid, universe: 1, address: addr, hang: true, position: [x, -0.024, 0], ...extra });
  addr += CH[kind];
  return f;
};
// Speelplekken (kan Floris later verschuiven): piano links, zang+gitaar midden, bas rechts
const P = { piano: [-2.0, 1.3, -2.2], zang: [0, 1.5, -1.6], bas: [2.0, 1.5, -2.2] };

// Front: 6x EclProfile, 3 links + 3 rechts, kruisend (2 per muzikant)
const fohL = [-3.4, -2.8, -2.2], fohR = [2.2, 2.8, 3.4];
const doelL = [P.bas, P.zang, P.piano], doelR = [P.bas, P.zang, P.piano];
fohL.forEach((x, i) => fx(foh, x, 'profiel', 101 + i, `Front L${i + 1}`, { focus: doelL[i], preview: { intensity: 0.85, color: '#fff1dc' } }));
fohR.forEach((x, i) => fx(foh, x, 'profiel', 104 + i, `Front R${i + 1}`, { focus: doelR[i], preview: { intensity: 0.85, color: '#fff1dc' } }));

// Zijbuizen: 4x EclFresnel per kant. Buis draait 90°: lokaal x = -(wereld z - (-1.75))
const zs = [0.2, -1.1, -2.4, -3.7];
[[zijL, -1, 201], [zijR, 1, 205]].forEach(([p, s, f0]) => zs.forEach((z, i) => {
  const voor = i < 2; // voorste 2 = zijlicht, achterste 2 = tegenlicht
  const focus = voor ? [-s * 1.0, 1.2, -1.9] : [-s * 0.6, 1.0, -0.6];
  fx(p, -(z + 1.75), 'fresnel', f0 + i, `Zij ${s < 0 ? 'L' : 'R'}${i + 1}`, { focus, preview: { intensity: 0.7, color: voor ? '#ffb070' : '#3a5bff' } });
}));

// Toplicht: 4x CLF Hercules op roede 3 (boven het midden van het speelvlak)
[-2.1, -0.7, 0.7, 2.1].forEach((x, i) => fx(roeden[2], x, 'hercules', 301 + i, `Top ${i + 1}`, { focus: [x, 0, -2.2], preview: { intensity: 0.6, color: '#7a3cff' } }));

// Beweging: 4x Prolights PixieWashXB achter op roede 1
[-2.4, -0.8, 0.8, 2.4].forEach((x, i) => fx(roeden[0], x, 'pixie', 401 + i, `Pixie ${i + 1}`, { preview: { intensity: 0.8, color: '#ff3a8a', tilt: -35, pan: x < 0 ? 20 : -20, zoom: 0.3 } }));

// Zaallicht: 12 LED-downlights in het plafond boven de tribune (3 kolommen x 4 rijen, zie tribunefoto).
// Eigen universe 2, want zaallicht loopt via het theater.
let hl = 0;
for (const z of [2.0, 4.0, 6.0, 8.0]) for (const x of [-2.6, 0, 2.6]) {
  hl++;
  add('fixture', { name: `Zaallicht ${hl}`, parent: null, typeId: 'gen-house-led', fid: 900 + hl, universe: 2, address: hl, hang: true, position: [x, H - 0.15, z], preview: { intensity: 0 } });
}

const doc = {
  app: 'RigView', version: 1, name: 'Vestzaktheater Kampen',
  settings: { haze: 0.35, ambient: 0.05, bloom: 0.8, quality: 'low', shadows: true, labels: true, designLight: true, snap: true, snapMove: 0.05, snapRotate: 15, floorGrid: false, viewMode: 'stage', dimensions: true, focusLines: true },
  objects: O, customTypes: [], notes: [],
};
fs.writeFileSync(out, JSON.stringify(doc, null, 1));
console.log('ok', O.length, 'objecten,', O.filter((o) => o.type === 'fixture').length, 'lampen, laatste adres', addr - 1);
