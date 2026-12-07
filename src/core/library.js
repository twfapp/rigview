// Ingebouwde fixturebibliotheek + attribuutdefinities.
// Een fixturetype beschrijft het uiterlijk (kind/body), het licht (beam, lumen)
// en de DMX-indeling (channels). Eigen types worden in het ontwerpbestand bewaard.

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
  { type: 'person', name: 'Persoon (schaal 1,80 m)', icon: 'person', defaults: { height: 1.8, color: '#c9c3b8' } },
  { type: 'floor', name: 'Zaalvloer', icon: 'floor', defaults: { width: 40, depth: 40, color: '#141416' } },
];

export function typeChannelCount(t) { return t.channels.length; }

export function findAttrIndex(t, attr) {
  return t.channels.findIndex((c) => c.attr === attr);
}

export function isMoving(t) { return MOVING_KINDS.has(t.kind); }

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
