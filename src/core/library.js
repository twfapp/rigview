// Ingebouwde fixturebibliotheek + attribuutdefinities.
// Een fixturetype beschrijft het uiterlijk (kind/body), het licht (beam, lumen)
// en de DMX-indeling (channels). Eigen types worden in het ontwerpbestand bewaard.

import { PROP_CATALOG } from './props.js';

export const ATTRS = {
  none: 'Niet gebruikt',
  intensity: 'Dimmer', intensityFine: 'Dimmer fijn',
  shutter: 'Shutter / strobe',
  red: 'Rood', green: 'Groen', blue: 'Blauw', white: 'Wit', amber: 'Amber', lime: 'Lime', uv: 'UV',
  cyan: 'Cyaan', magenta: 'Magenta', yellow: 'Geel', ctc: 'CTO / CTC',
  colorWheel: 'Kleurenwiel',
  pan: 'Pan', panFine: 'Pan fijn', tilt: 'Tilt', tiltFine: 'Tilt fijn',
  zoom: 'Zoom', focus: 'Focus', iris: 'Iris',
  gobo: 'Gobo', goboRot: 'Gobo rotatie', prism: 'Prisma', frost: 'Frost',
  speed: 'Snelheid', control: 'Control / reset', macro: 'Macro / mode',
};

export const KINDS = {
  'moving-spot': 'Moving head spot',
  'moving-wash': 'Moving head wash',
  'moving-beam': 'Moving head beam',
  'par': 'PAR (conventioneel)',
  'led-par': 'LED PAR',
  'profile': 'Profielspot',
  'fresnel': 'Fresnel / PC',
  'led-bar': 'LED-bar / cyc',
  'blinder': 'Blinder',
  'strobe': 'Strobe',
  'house': 'Zaallicht / downlight',
  'flood': 'Floodlight / werklicht',
};

export const MOVING_KINDS = new Set(['moving-spot', 'moving-wash', 'moving-beam']);

// Shutter-tabellen: [van, tot, type]
const SH_STROBE_HIGH = [[0, 9, 'open'], [10, 255, 'strobe']];
const SH_SPOT = [[0, 31, 'closed'], [32, 63, 'open'], [64, 95, 'strobe'], [96, 127, 'open'], [128, 255, 'strobe']];

const WHEEL_STD = [
  { from: 0, to: 9, color: '#ffffff', name: 'Open' },
  { from: 10, to: 19, color: '#ff2a1a', name: 'Rood' },
  { from: 20, to: 29, color: '#ff8a00', name: 'Oranje' },
  { from: 30, to: 39, color: '#ffe600', name: 'Geel' },
  { from: 40, to: 49, color: '#28e02c', name: 'Groen' },
  { from: 50, to: 59, color: '#00d7ff', name: 'Cyaan' },
  { from: 60, to: 69, color: '#1a3cff', name: 'Blauw' },
  { from: 70, to: 79, color: '#b01aff', name: 'Paars' },
  { from: 80, to: 89, color: '#ff2ac8', name: 'Magenta' },
  { from: 90, to: 99, color: '#ffc68a', name: 'CTO' },
  { from: 100, to: 255, color: '#ffffff', name: 'Scroll' },
];

// Generiek gobowiel (afbeeldingen uit de QLC+-bibliotheek, map public/gobos/Others)
const GOBO_STD = [
  { from: 0, to: 7, img: null, name: 'Open' },
  ...['gobo00001.svg', 'gobo00005.svg', 'gobo00006.svg', 'gobo00011.svg', 'gobo00014.svg', 'gobo00020.svg', 'gobo00026.svg'].map((f, i) => ({ from: 8 + i * 8, to: 15 + i * 8, img: `Others/${f}`, name: `Gobo ${i + 1}` })),
  { from: 64, to: 255, img: null, name: 'Shake / scroll' },
];

const ch = (...attrs) => attrs.map((a) => (typeof a === 'string' ? { attr: a } : a));

export const BUILTIN_TYPES = [
  {
    id: 'gen-dimmer-par64', name: 'PAR 64 (dimmer)', manufacturer: 'Generiek', kind: 'par',
    beam: { min: 24, max: 24 }, lumens: 6000, cct: 3200, power: 1000,
    channels: ch('intensity'),
  },
  {
    id: 'gen-profile-26', name: 'Profielspot 26°', manufacturer: 'Generiek', kind: 'profile',
    beam: { min: 26, max: 26 }, lumens: 7000, cct: 3200, power: 750, edge: 0.08,
    channels: ch('intensity'),
  },
  {
    id: 'gen-profile-1530', name: 'Profielspot zoom 15–30°', manufacturer: 'Generiek', kind: 'profile',
    beam: { min: 15, max: 30 }, lumens: 7000, cct: 3200, power: 750, edge: 0.08,
    channels: ch('intensity'),
  },
  {
    id: 'gen-fresnel-1k', name: 'Fresnel 1 kW', manufacturer: 'Generiek', kind: 'fresnel',
    beam: { min: 40, max: 40 }, lumens: 5000, cct: 3200, power: 1000, edge: 0.6,
    channels: ch('intensity'),
  },
  {
    id: 'gen-ledpar-rgbw6', name: 'LED PAR RGBW (6 kan.)', manufacturer: 'Generiek', kind: 'led-par',
    beam: { min: 25, max: 25 }, lumens: 3500, power: 180, edge: 0.5,
    shutterMap: SH_STROBE_HIGH,
    channels: ch('intensity', 'red', 'green', 'blue', 'white', 'shutter'),
  },
  {
    id: 'gen-ledpar-rgb3', name: 'LED PAR RGB (3 kan.)', manufacturer: 'Generiek', kind: 'led-par',
    beam: { min: 25, max: 25 }, lumens: 2500, power: 120, edge: 0.5,
    channels: ch('red', 'green', 'blue'),
  },
  {
    id: 'gen-spot-18', name: 'Moving Spot CMY (18 kan.)', manufacturer: 'Generiek', kind: 'moving-spot',
    beam: { min: 8, max: 38 }, lumens: 18000, power: 470, pan: 540, tilt: 270, edge: 0.06,
    shutterMap: SH_SPOT, wheel: WHEEL_STD, gobo: GOBO_STD,
    channels: ch('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'shutter', 'intensity', 'intensityFine',
      'cyan', 'magenta', 'yellow', 'ctc', 'colorWheel', 'gobo', 'goboRot', 'prism', 'focus', 'zoom'),
  },
  {
    id: 'gen-wash-14', name: 'Moving Wash RGBW (14 kan.)', manufacturer: 'Generiek', kind: 'moving-wash',
    beam: { min: 6, max: 55 }, lumens: 12000, power: 400, pan: 540, tilt: 270, edge: 0.7,
    shutterMap: SH_STROBE_HIGH,
    channels: ch('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'shutter', 'intensity', 'intensityFine',
      'red', 'green', 'blue', 'white', 'ctc', 'zoom'),
  },
  {
    id: 'gen-beam-16', name: 'Moving Beam (16 kan.)', manufacturer: 'Generiek', kind: 'moving-beam',
    beam: { min: 2, max: 4 }, lumens: 9000, power: 280, pan: 540, tilt: 270, edge: 0.02,
    shutterMap: SH_STROBE_HIGH, wheel: WHEEL_STD, gobo: GOBO_STD,
    channels: ch('colorWheel', 'shutter', 'intensity', 'gobo', 'prism', 'none', 'focus', 'pan', 'panFine',
      'tilt', 'tiltFine', 'speed', 'none', 'control', 'none', 'none'),
  },
  {
    id: 'gen-ledbar-rgbw4', name: 'LED-bar / cyc RGBW (4 kan.)', manufacturer: 'Generiek', kind: 'led-bar',
    beam: { min: 70, max: 70 }, lumens: 4000, power: 200, edge: 0.9,
    channels: ch('red', 'green', 'blue', 'white'),
  },
  {
    id: 'gen-blinder-2', name: 'Blinder 2-lite', manufacturer: 'Generiek', kind: 'blinder',
    beam: { min: 60, max: 60 }, lumens: 8000, cct: 2900, power: 1300, edge: 0.9,
    channels: ch('intensity'),
  },
  {
    id: 'gen-strobe-2', name: 'Strobe (2 kan.)', manufacturer: 'Generiek', kind: 'strobe',
    beam: { min: 90, max: 90 }, lumens: 10000, cct: 6000, power: 1500, edge: 1,
    shutterMap: [[0, 9, 'open'], [10, 255, 'strobe']],
    channels: ch('intensity', 'shutter'),
  },
  // ---- standaard theater/zaal ----
  { id: 'gen-par56', name: 'PAR 56 (dimmer)', manufacturer: 'Generiek', kind: 'par', beam: { min: 18, max: 18 }, lumens: 3500, cct: 3200, power: 300, channels: ch('intensity'), physical: { width: 210, height: 260, depth: 260, weight: 2.2, power: 300, lamp: 'PAR56 300 W' } },
  { id: 'gen-par16', name: 'PAR 16 birdie (dimmer)', manufacturer: 'Generiek', kind: 'par', beam: { min: 12, max: 12 }, lumens: 600, cct: 3000, power: 50, channels: ch('intensity'), physical: { width: 70, height: 110, depth: 110, weight: 0.5, power: 50, lamp: 'GU10 50 W' } },
  { id: 'gen-profile-19', name: 'Profielspot 19° (750 W)', manufacturer: 'Generiek', kind: 'profile', beam: { min: 19, max: 19 }, lumens: 9000, cct: 3200, power: 750, edge: 0.08, channels: ch('intensity'), physical: { width: 300, height: 450, depth: 600, weight: 7.5, power: 750, lamp: 'HPL 750 W' } },
  { id: 'gen-profile-36', name: 'Profielspot 36° (750 W)', manufacturer: 'Generiek', kind: 'profile', beam: { min: 36, max: 36 }, lumens: 9500, cct: 3200, power: 750, edge: 0.08, channels: ch('intensity'), physical: { width: 300, height: 450, depth: 560, weight: 7.3, power: 750, lamp: 'HPL 750 W' } },
  { id: 'gen-profile-50', name: 'Profielspot 50° (750 W)', manufacturer: 'Generiek', kind: 'profile', beam: { min: 50, max: 50 }, lumens: 9500, cct: 3200, power: 750, edge: 0.1, channels: ch('intensity'), physical: { width: 300, height: 450, depth: 520, weight: 7, power: 750, lamp: 'HPL 750 W' } },
  { id: 'gen-ledprofile-rgbw', name: 'LED-profielspot RGBW 200 W', manufacturer: 'Generiek', kind: 'profile', beam: { min: 26, max: 26 }, lumens: 7000, power: 220, edge: 0.08, shutterMap: SH_STROBE_HIGH, channels: ch('intensity', 'red', 'green', 'blue', 'white', 'shutter'), physical: { width: 300, height: 450, depth: 600, weight: 8.5, power: 220, lamp: 'LED RGBW 200 W' } },
  { id: 'gen-pc-1k', name: 'PC 1 kW', manufacturer: 'Generiek', kind: 'fresnel', beam: { min: 8, max: 60 }, lumens: 14000, cct: 3200, power: 1000, edge: 0.4, channels: ch('intensity'), physical: { width: 300, height: 340, depth: 340, weight: 6, power: 1000, lamp: 'T19 1000 W' } },
  { id: 'gen-fresnel-2k', name: 'Fresnel 2 kW', manufacturer: 'Generiek', kind: 'fresnel', beam: { min: 10, max: 60 }, lumens: 30000, cct: 3200, power: 2000, edge: 0.7, channels: ch('intensity'), physical: { width: 390, height: 430, depth: 430, weight: 10, power: 2000, lamp: 'CP/41 2000 W' } },
  { id: 'gen-ledfresnel-ww-cw', name: 'LED-fresnel warm/koud 150 W', manufacturer: 'Generiek', kind: 'fresnel', beam: { min: 15, max: 55 }, lumens: 6000, cct: 4300, power: 170, edge: 0.7, channels: ch('intensity', 'ctc', 'zoom'), physical: { width: 290, height: 330, depth: 330, weight: 6, power: 170, lamp: 'LED 150 W 2700–6500 K' } },
  { id: 'gen-followspot', name: 'Volgspot 2,5 kW', manufacturer: 'Generiek', kind: 'profile', beam: { min: 4, max: 12 }, lumens: 60000, cct: 5600, power: 2500, edge: 0.06, channels: ch('intensity', 'iris', 'zoom'), physical: { width: 450, height: 500, depth: 1500, weight: 45, power: 2500, lamp: 'HMI 2500 W' } },
  { id: 'gen-cyc-1k', name: 'Horizonlamp / cyc 1 kW', manufacturer: 'Generiek', kind: 'flood', beam: { min: 90, max: 90 }, lumens: 22000, cct: 3200, power: 1000, edge: 0.95, channels: ch('intensity'), physical: { width: 320, height: 300, depth: 200, weight: 4.5, power: 1000, lamp: 'R7s 1000 W' } },
  { id: 'gen-molefay-2', name: 'Molefay 2-lite', manufacturer: 'Generiek', kind: 'blinder', beam: { min: 50, max: 50 }, lumens: 13000, cct: 3000, power: 1300, edge: 0.9, channels: ch('intensity', 'intensity'), physical: { width: 560, height: 280, depth: 200, weight: 6, power: 1300, lamp: '2 × DWE 650 W' } },
  { id: 'gen-molefay-4', name: 'Molefay 4-lite', manufacturer: 'Generiek', kind: 'blinder', beam: { min: 50, max: 50 }, lumens: 26000, cct: 3000, power: 2600, edge: 0.9, channels: ch('intensity', 'intensity'), physical: { width: 560, height: 560, depth: 200, weight: 11, power: 2600, lamp: '4 × DWE 650 W' } },
  { id: 'gen-strobe-led', name: 'LED-strobe 1000 W (4 kan.)', manufacturer: 'Generiek', kind: 'strobe', beam: { min: 100, max: 100 }, lumens: 40000, cct: 6000, power: 1000, edge: 1, shutterMap: [[0, 9, 'open'], [10, 255, 'strobe']], channels: ch('intensity', 'shutter', 'none', 'none'), physical: { width: 520, height: 220, depth: 170, weight: 8, power: 1000, lamp: 'LED' } },
  { id: 'gen-pixelbar-rgb', name: 'LED-pixelbar 1 m RGB', manufacturer: 'Generiek', kind: 'led-bar', beam: { min: 30, max: 30 }, lumens: 2000, power: 120, edge: 0.8, channels: ch('red', 'green', 'blue'), physical: { width: 1000, height: 90, depth: 80, weight: 3, power: 120, lamp: 'LED RGB' } },
  // LED-bar 8 cellen RGBW: 24 leds, per 3 leds één cel. 32 kanalen = 8 × (R G B W):
  // kanaal 1–4 = cel 1, 5–8 = cel 2, … 29–32 = cel 8. Elke cel is een eigen lichtbron (shape 'pixbar').
  { id: 'gen-ledbar-8cell-rgbw', name: 'Generic LED bar 8 cell RGBW (32 kan.)', manufacturer: 'Generiek', kind: 'led-bar', shape: 'pixbar', cells: 8, ledsPerCell: 3, beam: { min: 25, max: 25 }, lumens: 2400, power: 110, edge: 0.8,
    channels: ch(...Array.from({ length: 8 }, (_, i) => [['red', 'rood'], ['green', 'groen'], ['blue', 'blauw'], ['white', 'wit']].map(([attr, nl]) => ({ attr, label: `Cel ${i + 1} ${nl}` }))).flat()),
    physical: { width: 1000, height: 110, depth: 90, weight: 3.5, power: 110, lamp: '24 × 4 W RGBW LED (8 cellen × 3 leds)' } },
  // ---- zaallicht, werklicht, floodlights ----
  { id: 'gen-house-led', name: 'Zaallicht LED-downlight', manufacturer: 'Generiek', kind: 'house', beam: { min: 60, max: 60 }, lumens: 2500, cct: 3000, power: 30, edge: 0.8, channels: ch('intensity'), physical: { width: 220, height: 160, depth: 220, weight: 1.5, power: 30, lamp: 'LED 3000 K' } },
  { id: 'gen-house-led-tw', name: 'Zaallicht LED warm/koud (2 kan.)', manufacturer: 'Generiek', kind: 'house', beam: { min: 60, max: 60 }, lumens: 3000, cct: 4000, power: 40, edge: 0.8, channels: ch('intensity', 'ctc'), physical: { width: 220, height: 160, depth: 220, weight: 1.6, power: 40, lamp: 'LED 2700–6500 K' } },
  { id: 'gen-house-halogen', name: 'Zaallicht halogeen 500 W', manufacturer: 'Generiek', kind: 'house', beam: { min: 70, max: 70 }, lumens: 9000, cct: 2900, power: 500, edge: 0.85, channels: ch('intensity'), physical: { width: 300, height: 250, depth: 300, weight: 3, power: 500, lamp: 'Halogeen 500 W' } },
  { id: 'gen-house-pendel', name: 'Pendellamp zaal (hanglamp)', manufacturer: 'Generiek', kind: 'house', beam: { min: 100, max: 100 }, lumens: 4000, cct: 2700, power: 60, edge: 0.95, channels: ch('intensity'), physical: { width: 450, height: 350, depth: 450, weight: 4, power: 60, lamp: 'LED 2700 K' } },
  // ---- zaal-ledstrips (profiel met melkwitte afdekking; lengte per strip in te stellen) ----
  { id: 'gen-strip-w', name: 'Zaal LED-strip wit (1 kan.)', manufacturer: 'Generiek', kind: 'led-bar', shape: 'strip', beam: { min: 120, max: 120 }, lumens: 2400, cct: 3000, power: 30, edge: 1, channels: ch('intensity'), physical: { width: 2000, height: 12, depth: 22, weight: 0.6, power: 30, lamp: 'LED-strip 3000 K, per 2 m' } },
  { id: 'gen-strip-tw', name: 'Zaal LED-strip dimmer + kleurtemp. (2 kan.)', manufacturer: 'Generiek', kind: 'led-bar', shape: 'strip', beam: { min: 120, max: 120 }, lumens: 2400, cct: 4000, power: 30, edge: 1, channels: ch('intensity', 'ctc'), physical: { width: 2000, height: 12, depth: 22, weight: 0.6, power: 30, lamp: 'LED-strip 2700 + 6500 K, per 2 m' } },
  { id: 'gen-strip-rgb', name: 'Zaal LED-strip RGB (3 kan.)', manufacturer: 'Generiek', kind: 'led-bar', shape: 'strip', beam: { min: 120, max: 120 }, lumens: 1500, power: 30, edge: 1, channels: ch('red', 'green', 'blue'), physical: { width: 2000, height: 12, depth: 22, weight: 0.6, power: 30, lamp: 'LED-strip RGB, per 2 m' } },
  { id: 'gen-strip-rgbw', name: 'Zaal LED-strip RGBW (4 kan.)', manufacturer: 'Generiek', kind: 'led-bar', shape: 'strip', beam: { min: 120, max: 120 }, lumens: 2000, power: 36, edge: 1, channels: ch('red', 'green', 'blue', 'white'), physical: { width: 2000, height: 12, depth: 22, weight: 0.6, power: 36, lamp: 'LED-strip RGBW, per 2 m' } },
  { id: 'gen-strip-drgbw', name: 'Zaal LED-strip dimmer + RGBW (5 kan.)', manufacturer: 'Generiek', kind: 'led-bar', shape: 'strip', beam: { min: 120, max: 120 }, lumens: 2000, power: 36, edge: 1, channels: ch('intensity', 'red', 'green', 'blue', 'white'), physical: { width: 2000, height: 12, depth: 22, weight: 0.6, power: 36, lamp: 'LED-strip RGBW met master, per 2 m' } },
  { id: 'gen-worklight-led', name: 'Werklicht LED-bouwlamp 100 W', manufacturer: 'Generiek', kind: 'flood', beam: { min: 110, max: 110 }, lumens: 11000, cct: 5000, power: 100, edge: 0.95, channels: ch('intensity'), physical: { width: 300, height: 260, depth: 90, weight: 2.5, power: 100, lamp: 'LED 5000 K' } },
  { id: 'gen-worklight-tl', name: 'Werklicht TL-armatuur 2 × 58 W', manufacturer: 'Generiek', kind: 'flood', beam: { min: 120, max: 120 }, lumens: 9000, cct: 4000, power: 116, edge: 1, channels: ch('intensity'), physical: { width: 1550, height: 100, depth: 160, weight: 4, power: 116, lamp: 'TL 2 × 58 W' } },
  { id: 'gen-flood-rgbw', name: 'LED-floodlight RGBW 200 W (6 kan.)', manufacturer: 'Generiek', kind: 'flood', beam: { min: 40, max: 40 }, lumens: 9000, power: 220, edge: 0.85, shutterMap: SH_STROBE_HIGH, channels: ch('intensity', 'red', 'green', 'blue', 'white', 'shutter'), physical: { width: 400, height: 330, depth: 150, weight: 7, power: 220, lamp: 'LED RGBW' } },
  { id: 'gen-flood-ww', name: 'LED-floodlight wit 300 W', manufacturer: 'Generiek', kind: 'flood', beam: { min: 60, max: 60 }, lumens: 30000, cct: 5600, power: 300, edge: 0.9, channels: ch('intensity'), physical: { width: 450, height: 360, depth: 130, weight: 8, power: 300, lamp: 'LED 5600 K' } },
  { id: 'gen-exit', name: 'Noodverlichting / exit-bord', manufacturer: 'Generiek', kind: 'flood', beam: { min: 120, max: 120 }, lumens: 150, cct: 5000, power: 5, edge: 1, channels: ch('intensity'), physical: { width: 360, height: 180, depth: 50, weight: 1, power: 5, lamp: 'LED' } },
];

// Vrije (niet-fixture) objecten die je in de scène kunt zetten.
export const OBJECT_CATALOG = [
  { type: 'truss', name: 'Truss (vierkant)', icon: 'truss', defaults: { length: 6, size: 0.29, style: 'box', color: '#b9bec6' } },
  { type: 'truss', name: 'Truss (driehoek)', icon: 'truss3', defaults: { length: 6, size: 0.29, style: 'tri', color: '#b9bec6' } },
  { type: 'pipe', name: 'Trekstang / batten', icon: 'pipe', defaults: { length: 10, diameter: 0.048, color: '#2a2c30' } },
  { type: 'stage', name: 'Toneelvloer / podium', icon: 'stage', defaults: { width: 12, depth: 8, height: 1, color: '#2b2b2e' } },
  { type: 'box', name: 'Blok / decorstuk', icon: 'box', defaults: { width: 1, height: 1, depth: 1, color: '#8a8f99' } },
  { type: 'wall', name: 'Wand / cyclorama', icon: 'wall', defaults: { width: 12, height: 7, thickness: 0.05, color: '#e8e6e0' } },
  { type: 'screen', name: 'LED-scherm', icon: 'screen', defaults: { width: 4, height: 2.25, color: '#1a3cff', brightness: 0 } },
  { type: 'seating', name: 'Tribune / stoelrijen', icon: 'grid', defaults: { width: 14, rows: 10, rowDepth: 0.9, rise: 0.15, seatWidth: 0.55, aisle: 1.2, color: '#5a1f24' } },
  { type: 'person', name: 'Persoon (schaal 1,80 m)', icon: 'person', defaults: { height: 1.8, color: '#c9c3b8' } },
  { type: 'person', name: 'Persoon zittend (op kruk)', icon: 'person', defaults: { style: 'sit', height: 1.8, color: '#c9c3b8' } },
  ...PROP_CATALOG,
  { type: 'floor', name: 'Zaalvloer', icon: 'floor', defaults: { width: 40, depth: 40, color: '#141416' } },
];

export function typeChannelCount(t) { return t.channels.length; }

// LED-bars met losse cellen automatisch herkennen (GDTF, Open Fixture Library, QLC+): als een
// kleurkanaal meerdere keren voorkomt (R G B × 8 = 8 cellen), wordt het een 'pixbar' met zoveel
// cellen. Elke cel krijgt dan zijn eigen lichtbron en kleur. Een eigen 'shape' of noCells: true gaat voor.
const CELL_COLORS = ['red', 'green', 'blue', 'white', 'amber', 'lime', 'uv', 'cyan'];
export function autoCells(t) {
  if (!t || t.shape || t.noCells || t.kind !== 'led-bar' || !Array.isArray(t.channels)) return null;
  let n = 0;
  for (const a of CELL_COLORS) n = Math.max(n, t.channels.filter((c) => c.attr === a).length);
  if (n < 2 || n > 64) return null;
  // aantal leds per cel uit de naam ('24 leds', '8 cell'), anders een redelijke schatting
  const nm = `${t.name || ''} ${t.physical?.lamp || ''}`;
  const leds = +(nm.match(/(\d+)\s*(?:x|×)?\s*(?:\d+\s*w\s*)?leds?\b/i)?.[1] || 0);
  const ledsPerCell = leds && leds % n === 0 ? leds / n : n >= 12 ? 1 : 3;
  return { shape: 'pixbar', cells: n, ledsPerCell, autoCells: true };
}

export function findAttrIndex(t, attr) {
  return t.channels.findIndex((c) => c.attr === attr);
}

export function isMoving(t) { return MOVING_KINDS.has(t.kind); }
// Balken (ledbar, cel-balk, strip, Compar-balk) kantelen alleen in hun beugel: richten = alleen tilt,
// de balk blijft evenwijdig aan de truss.
export function aimsTiltOnly(t) { return !!t && !MOVING_KINDS.has(t.kind) && (t.kind === 'led-bar' || ['pixbar', 'strip', 'bar4'].includes(t.shape)); }

export function cctToRgb(k) {
  // Benadering Tanner Helland
  const t = k / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); }
  if (t >= 66) b = 255; else if (t <= 19) b = 0; else b = 138.52 * Math.log(t - 10) - 305.04;
  const c = (v) => Math.max(0, Math.min(255, v)) / 255;
  return [c(r), c(g), c(b)];
}
