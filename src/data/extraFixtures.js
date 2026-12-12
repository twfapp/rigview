// RigView – extra fixtures die niet in de QLC+/OFL-bibliotheek zitten (handmatig ingevoerd).
// Afmetingen in mm, gewicht in kg, vermogen in W. Formaat = zelfde als fixture-catalog.json.
//
// Bronnen: specificaties van fabrikant/verkoper (Ayra via bax-shop.nl + handleiding Vision 360 BSW,
// Elation via elationlighting.com, Prolights via musiclights.it). Waar de exacte kanaalvolgorde niet
// openbaar was is die benaderd (mode heet dan '… (≈)'). Voor live sturen met precies de juiste patch:
// gebruik dezelfde fixture uit GDTF Share (rechtsklik → Downloaden) of pas hem aan in de fixture-editor.

const G = (...f) => f.map((x, i) => ({ from: 10 + i * 10, to: 19 + i * 10, img: `Others/${x}`, name: `Gobo ${i + 1}` }));
const GOBO_OPEN = { from: 0, to: 9, img: null, name: 'Open' };
const ROT_GOBOS = [GOBO_OPEN, ...G('gobo00001.svg', 'gobo00005.svg', 'gobo00006.svg', 'gobo00011.svg', 'gobo00014.svg', 'gobo00020.svg', 'gobo00026.svg')];
const FIX_GOBOS = [GOBO_OPEN, ...G('gobo00007.svg', 'gobo00008.svg', 'gobo00012.svg', 'gobo00013.svg', 'gobo00015.svg', 'gobo00016.svg', 'gobo00017.svg', 'gobo00018.svg')];
const WHEEL = (names) => [{ from: 0, to: 9, color: '#ffffff', name: 'Open' }, ...names.map(([n, c], i) => ({ from: 10 + i * 10, to: 19 + i * 10, color: c, name: n })), { from: 10 + names.length * 10, to: 255, color: '#ffffff', name: 'Scroll' }];
const WHEEL8 = WHEEL([['Rood', '#ff2a1a'], ['Oranje', '#ff8a00'], ['Geel', '#ffe600'], ['Groen', '#28e02c'], ['Lichtblauw', '#00d7ff'], ['Blauw', '#1a3cff'], ['Paars', '#8a2bff'], ['Roze', '#ff2ac8']]);
const WHEEL10 = WHEEL([['Rood', '#ff2a1a'], ['Oranje', '#ff8a00'], ['Geel', '#ffe600'], ['Groen', '#28e02c'], ['Lichtblauw', '#00d7ff'], ['Blauw', '#1a3cff'], ['Paars', '#8a2bff'], ['Roze', '#ff2ac8'], ['CTO', '#ffc68a'], ['CTB', '#cfe3ff']]);
const SH_SPOT = [[0, 7, 'closed'], [8, 15, 'open'], [16, 131, 'strobe'], [132, 139, 'open'], [140, 255, 'strobe']];
const SH_LED = [[0, 9, 'closed'], [10, 19, 'open'], [20, 255, 'strobe']];

const C = (...list) => list.map((x) => (Array.isArray(x) ? x : [x, LABEL[x] || x]));
const LABEL = {
  pan: 'Pan', panFine: 'Pan fine', tilt: 'Tilt', tiltFine: 'Tilt fine', speed: 'P/T speed', control: 'Control', colorWheel: 'Color wheel',
  gobo: 'Gobo', goboRot: 'Gobo rotation', prism: 'Prism', focus: 'Focus', zoom: 'Zoom', iris: 'Iris', frost: 'Frost', shutter: 'Shutter / strobe',
  intensity: 'Dimmer', intensityFine: 'Dimmer fine', cyan: 'Cyan', magenta: 'Magenta', yellow: 'Yellow', ctc: 'CTO', red: 'Red', green: 'Green',
  blue: 'Blue', white: 'White', amber: 'Amber', lime: 'Lime / mint', uv: 'UV', none: '—', macro: 'Macro',
};
const BLADES = () => ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'].map((b) => ['none', `Blade ${b}`]);

const spot = (id, man, name, phys, modes, extra = {}) => ({ id: `rv-${id}`, source: 'rigview', manufacturer: man, name, category: extra.category || 'Moving Head', kind: extra.kind || 'moving-spot', physical: phys, modes });

export const EXTRA_FIXTURES = [
  // ---------------- Ayra ----------------
  spot('ayra-vision360bsw', 'Ayra', 'Vision 360 BSW', { width: 379, height: 585, depth: 255, weight: 22, power: 500, lamp: '360 W wit LED', cct: 5800, lumens: 14000, lensMin: 3, lensMax: 48, panMax: 540, tiltMax: 270 }, [
    { name: '20 kanalen', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'colorWheel', ['gobo', 'Rotating gobo wheel'], 'goboRot', ['gobo', 'Fixed gobo wheel'], 'shutter', 'intensity', 'cyan', 'magenta', 'yellow', 'ctc', 'focus', 'zoom', 'prism', 'frost', 'speed', 'control'), shutterMap: SH_SPOT, wheel: WHEEL10, gobo: ROT_GOBOS },
    { name: '18 kanalen', channels: C('pan', 'tilt', 'colorWheel', ['gobo', 'Rotating gobo wheel'], 'goboRot', ['gobo', 'Fixed gobo wheel'], 'shutter', 'intensity', 'cyan', 'magenta', 'yellow', 'ctc', 'focus', 'zoom', 'prism', 'frost', 'speed', 'control'), shutterMap: SH_SPOT, wheel: WHEEL10, gobo: ROT_GOBOS },
  ]),
  spot('ayra-vision250bswip', 'Ayra', 'Vision 250BSW IP', { width: 350, height: 565, depth: 270, weight: 23, power: 400, lamp: '250 W wit LED 8000 K', cct: 8000, lumens: 9500, lensMin: 4, lensMax: 40, panMax: 540, tiltMax: 260 }, [
    { name: '21 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'colorWheel', ['gobo', 'Fixed gobo wheel'], ['gobo', 'Rotating gobo wheel'], 'goboRot', ['none', 'Gobo rotation fine'], 'prism', ['prism', 'Prism rotation'], 'frost', 'focus', 'zoom', ['none', 'Zoom fine'], ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
    { name: '17 kanalen (≈)', channels: C('pan', 'tilt', 'speed', 'intensity', 'shutter', 'colorWheel', ['gobo', 'Fixed gobo wheel'], ['gobo', 'Rotating gobo wheel'], 'goboRot', 'prism', ['prism', 'Prism rotation'], 'frost', 'focus', 'zoom', ['none', 'Effects'], ['none', 'Auto programs'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  // ERO 150BSW (MKII): exact volgens de Nederlandse handleiding MKII (v1.0, 13-06-2022) én het Hog-profiel
  // 'Ayra Ero 150 20ch' van Floris (zelfde indeling). 17 en 20 kanalen; kleurenwiel met 16 kleuren.
  // De handleiding noemt de kleuren alleen 'colour 1–16' (geen kleurnamen); echte kleuren: officieel GDTF-profiel.
  (() => {
    const shutter = [[0, 7, 'closed'], [8, 15, 'open'], [16, 131, 'strobe'], [132, 139, 'open'], [140, 181, 'strobe'], [182, 189, 'open'], [190, 231, 'strobe'], [232, 239, 'open'], [240, 247, 'strobe'], [248, 255, 'open']];
    const wheel = [{ from: 0, to: 15, color: '#ffffff', name: 'Open' }, ...Array.from({ length: 16 }, (_, i) => ({ from: 16 + i * 3, to: 18 + i * 3, name: `Colour ${i + 1}` })),
      { from: 64, to: 127, name: 'Kleurenwiel indexing' }, { from: 128, to: 189, name: 'Rotatie tegen de klok in' }, { from: 190, to: 193, name: 'Stop' }, { from: 194, to: 255, name: 'Rotatie met de klok mee' }];
    // Gobo-afbeeldingen: overgetrokken uit de Bax Music-demovideo van de ERO 150BSW MKII (scripts/ero-gobos).
    // Namen vast wiel volgens het officiële GDTF-profiel; maten van de beam reducers gemeten in de video.
    const A = (f) => `Ayra/ero-150bsw-${f}.metal.svg`;
    const fixNames = ['Beam 1/4', 'Beam 2/4', 'Beam 3/4', 'Beam 4/4', 'Bio', 'Radial shard'];
    const gobo = [{ from: 0, to: 7, img: null, name: 'Open' }, ...fixNames.map((n, i) => ({ from: 8 + i * 9, to: 16 + i * 9, img: A(`vast-${i + 1}`), name: n })), { from: 62, to: 67, name: 'Gobo 7' },
      { from: 68, to: 127, name: 'Gobo 1-7 shake' }, { from: 128, to: 189, name: 'Wielrotatie' }, { from: 190, to: 193, name: 'Stop' }, { from: 194, to: 255, name: 'Wielrotatie' }];
    const gobo2 = [{ from: 0, to: 7, img: null, name: 'Open' }, ...Array.from({ length: 6 }, (_, i) => ({ from: 8 + i * 9, to: 16 + i * 9, img: A(`rot-${i + 1}`), name: `Rotating gobo ${i + 1}` })),
      { from: 62, to: 127, name: 'Gobo 1-6 shake' }, { from: 128, to: 189, name: 'Wielrotatie' }, { from: 190, to: 193, name: 'Stop' }, { from: 194, to: 255, name: 'Wielrotatie' }];
    const common = { beam: { min: 11, max: 11 }, shutterMap: shutter, wheel, gobo, gobo2, prismMap: [{ from: 0, to: 7, facets: 0 }, { from: 8, to: 255, facets: 3 }], frostFrom: 129, exact: true };
    const mid = [['none', 'Show mode'], ['none', 'Pan/Tilt macro'], ['none', 'Macro speed'], ['colorWheel', 'Colour wheel'],
      ['gobo', 'Gobo wheel 1 (vast)'], ['gobo', 'Gobo wheel 2 (roterend)'], ['goboRot', 'Gobo rotation'], ['frost', 'Angle / Frost'],
      ['prism', 'Prism'], ['prism', 'Prism rotation'], 'focus', ['shutter', 'Shutter / strobe'], ['intensity', 'Dimmer']];
    return spot('ayra-ero150bsw', 'Ayra', 'ERO 150BSW (MKII)', { width: 290, height: 453, depth: 256, weight: 12, power: 189, lamp: '150 W wit LED', lumens: 4500, lensMin: 11, lensMax: 11, panMax: 540, tiltMax: 270 }, [
      { name: '17 kanalen', channels: C('pan', 'tilt', 'speed', ...mid, ['control', 'Special functions']), ...common },
      { name: '20 kanalen (zoals Hog)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', ...mid, ['none', 'No function'], ['control', 'Special functions']), ...common },
    ]);
  })(),
  spot('ayra-vision180beam', 'Ayra', 'Vision 180 Beam', { width: 300, height: 480, depth: 230, weight: 14, power: 250, lamp: '180 W LED', lumens: 5000, lensMin: 2, lensMax: 4, panMax: 540, tiltMax: 270 }, [
    { name: '16 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'colorWheel', 'gobo', 'prism', ['prism', 'Prism rotation'], ['prism', 'Prism 2'], 'frost', 'focus', ['none', 'Auto programs'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: FIX_GOBOS },
  ], { kind: 'moving-beam' }),
  spot('ayra-vision150wash', 'Ayra', 'Vision 150 Wash', { width: 300, height: 400, depth: 230, weight: 8, power: 180, lamp: '7 × 20 W RGBW LED', lumens: 3500, lensMin: 8, lensMax: 45, panMax: 540, tiltMax: 270 }, [
    { name: '15 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'red', 'green', 'blue', 'white', 'ctc', 'zoom', ['none', 'Auto programs'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  spot('ayra-vision105pixz', 'Ayra', 'Vision 105 PixZ', { width: 250, height: 330, depth: 180, weight: 5.5, power: 130, lamp: '7 × 15 W RGBW LED', lumens: 2500, lensMin: 5, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '14 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'red', 'green', 'blue', 'white', 'zoom', ['none', 'Auto programs'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  spot('ayra-vision1940pixzbee', 'Ayra', 'Vision 1940 PixZ-Bee Ring', { width: 395, height: 450, depth: 260, weight: 13, power: 560, lamp: '19 × 40 W RGBW LED', lumens: 12000, lensMin: 5, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '18 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'red', 'green', 'blue', 'white', 'ctc', 'zoom', ['none', 'Bee-eye rotation'], ['none', 'Ring effect'], ['none', 'Pixel effect'], ['none', 'Auto programs'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  spot('ayra-ero404', 'Ayra', 'ERO 404', { width: 200, height: 300, depth: 160, weight: 4.5, power: 75, lamp: '60 W wit LED', lumens: 1500, lensMin: 17, lensMax: 17, panMax: 540, tiltMax: 270 }, [
    { name: '13 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'colorWheel', 'gobo', 'goboRot', 'prism', ['none', 'Auto programs'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),

  // Compar Kit JR: balk met 4 losse RGBW-spotjes. Indeling exact volgens de handleiding (v1.0, 17-02-2020):
  // 4, 6, 7 en 18 kanalen; afmetingen 606 × 97 × 214 mm, 3,1 kg, 33 W, 33°.
  { ...spot('ayra-comparkitjr', 'Ayra', 'Compar Kit JR', { width: 606, height: 214, depth: 97, weight: 3.1, power: 33, lamp: '4 spots × 3 × 3 W RGBW LED', lumens: 1000, lensMin: 33, lensMax: 33, panMax: 0, tiltMax: 0 }, [
    { name: '4 kanalen', exact: true, channels: C(['red', 'Dimmer red'], ['green', 'Dimmer green'], ['blue', 'Dimmer blue'], ['white', 'Dimmer white']) },
    { name: '6 kanalen', exact: true, channels: C(['intensity', 'Master dimmer'], ['shutter', 'Strobe'], ['none', 'Playback colour'], ['none', 'Background colour'], ['none', 'Show selection'], ['none', 'Playback speed']),
      shutterMap: [[0, 5, 'open'], [6, 255, 'strobe']] },
    { name: '7 kanalen', exact: true, channels: C(['intensity', 'Master dimmer'], ['shutter', 'Strobe'], ['red', 'Dimmer red'], ['green', 'Dimmer green'], ['blue', 'Dimmer blue'], ['white', 'Dimmer white'], ['macro', 'Colour macros']),
      shutterMap: [[0, 5, 'open'], [6, 255, 'strobe']] },
    { name: '18 kanalen', exact: true, channels: C(['intensity', 'Master dimmer'], ['shutter', 'Strobe'],
        ...[1, 2, 3, 4].flatMap((n) => [['red', `Red ${n}`], ['green', `Green ${n}`], ['blue', `Blue ${n}`], ['white', `White ${n}`]])),
      shutterMap: [[0, 5, 'open'], [6, 255, 'strobe']] },
  ], { kind: 'led-bar', category: 'LED Bar' }), shape: 'bar4' },

  // ---------------- Elation (Fuze) ----------------
  spot('elation-fuzeprofile', 'Elation', 'Fuze Profile', { width: 407, height: 698, depth: 256, weight: 25, power: 540, lamp: '305 W RGBMA LED', cct: 6500, lumens: 10100, lensMin: 7, lensMax: 42, panMax: 540, tiltMax: 270 }, [
    { name: 'CMY 36 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'Green / magenta'], ['none', 'Color macros'], ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', ['none', 'Dim curve'], 'control', ['none', 'Fan'], ['none', 'Reserved']), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
    { name: 'RGBMA 38 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'red', 'green', 'blue', ['lime', 'Mint'], 'amber', 'ctc', ['none', 'Green / magenta'], ['none', 'Color macros'], ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', ['none', 'Dim curve'], 'control', ['none', 'Fan']), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
  ]),
  spot('elation-fuzeprofileplus', 'Elation', 'Fuze Profile+', { width: 408, height: 705, depth: 256, weight: 29, power: 781, lamp: '500 W RGBMA LED', cct: 6000, lumens: 12740, lensMin: 4, lensMax: 54, panMax: 540, tiltMax: 270 }, [
    { name: 'CMY 39 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'Green / magenta'], ['none', 'Color macros'], ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], ['prism', 'Linear prism'], 'frost', ['frost', 'Frost 2'], 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', ['none', 'Dim curve'], 'control', ['none', 'Fan']), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
    { name: 'RGBMA 43 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'red', 'green', 'blue', ['lime', 'Mint'], 'amber', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'Green / magenta'], ['none', 'Color macros'], ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], ['prism', 'Linear prism'], 'frost', ['frost', 'Frost 2'], 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', 'control'), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
  ]),
  spot('elation-fuzemaxprofile', 'Elation', 'Fuze Max Profile', { width: 540, height: 719, depth: 462, weight: 34.6, power: 1126, lamp: '800 W RGBMA LED', cct: 6500, lumens: 21000, lensMin: 7, lensMax: 53, panMax: 540, tiltMax: 270 }, [
    { name: 'CMY 38 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'Green / magenta'], ['none', 'Color macros'], ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], ['prism', 'Linear prism'], 'frost', ['frost', 'Frost 2'], 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', 'control', ['none', 'Fan']), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
    { name: 'RGBMA 40 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'red', 'green', 'blue', ['lime', 'Mint'], 'amber', 'ctc', ['none', 'Green / magenta'], ['none', 'Color macros'], ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], ['prism', 'Linear prism'], 'frost', ['frost', 'Frost 2'], 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', 'control', ['none', 'Fan']), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
  ]),
  spot('elation-fuzepfx', 'Elation', 'Fuze PFX', { width: 420, height: 700, depth: 280, weight: 22.7, power: 600, lamp: '400 W wit LED', cct: 6500, lumens: 15000, lensMin: 3, lensMax: 53, panMax: 540, tiltMax: 270 }, [
    { name: 'Standaard (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'colorWheel', 'cyan', 'magenta', 'yellow', 'ctc', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', ...BLADES(), ['none', 'Framing rotation'], 'speed', 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('elation-fuzesfx', 'Elation', 'Fuze SFX', { width: 400, height: 640, depth: 260, weight: 20.8, power: 432, lamp: '300 W wit LED', cct: 7000, lumens: 12135, lensMin: 4.5, lensMax: 38, panMax: 540, tiltMax: 270 }, [
    { name: 'Standaard (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'colorWheel', 'cyan', 'magenta', 'yellow', 'ctc', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], 'prism', ['prism', 'Prism rotation'], 'frost', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', 'speed', 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('elation-fuzespot', 'Elation', 'Fuze Spot', { width: 405, height: 650, depth: 256, weight: 23, power: 450, lamp: '305 W RGBMA LED', lumens: 9300, lensMin: 7, lensMax: 42, panMax: 540, tiltMax: 270 }, [
    { name: 'Standaard (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'red', 'green', 'blue', ['lime', 'Mint'], 'amber', 'ctc', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', 'shutter', 'intensity', 'intensityFine', 'speed', 'control'), shutterMap: SH_SPOT, gobo: ROT_GOBOS },
  ]),

  // ---------------- Prolights ----------------
  // Luma 1500SH: 38 kan. (EXT) volgens de handleiding van Music & Lights; 37 kan. zoals de Hog-bibliotheek.
  // EXT heeft één extra kanaal: 'P/T function' (kanaal 6). Daarna schuift alles één op.
  (() => {
    const std = ['pan', 'panFine', 'tilt', 'tiltFine', 'speed', ['none', 'Shutter function'], ['shutter', 'Shutter'], ['intensity', 'Dimmer'], ['none', 'Color function'], ['colorWheel', 'Color'],
      'cyan', 'magenta', 'yellow', ['ctc', 'CTO'], ['none', 'Rotating gobo function'], ['gobo', 'Rotating gobo'], ['goboRotFn', 'Gobo rotation function'], ['goboRot', 'Gobo rotation'],
      ['none', 'Gobo function'], ['gobo', 'Fixed gobo'], ['prism', 'Prism'], 'frost', ['none', 'Focus function'], 'focus', 'zoom', ['none', 'Iris functions'], 'iris', ...BLADES(), ['none', 'Blade rotation'], 'control'];
    const ext = [...std.slice(0, 5), ['none', 'P/T function'], ...std.slice(5)];
    const common = {
      shutterMap: [[0, 31, 'closed'], [32, 223, 'strobe'], [224, 255, 'open']],
      // kleurwiel: 7 kleuren + open, per 7 waarden (zelfde opbouw als de gobowielen)
      wheel: [{ from: 0, to: 6, color: '#ffffff', name: 'Open' }, ...Array.from({ length: 7 }, (_, i) => ({ from: 7 + i * 7, to: 13 + i * 7, name: `Colour ${i + 1}` })), { from: 56, to: 111, name: 'Indexed with blackout' }, { from: 112, to: 223, name: 'Bounce' }, { from: 224, to: 255, name: 'Wheel spin' }],
      // roterend gobowiel (handleiding p.22): index 0–48, met blackout 49–97, shake 98–223, wielspin 224–255
      gobo: [
        { from: 0, to: 6, img: null, name: 'Open' }, ...Array.from({ length: 6 }, (_, i) => ({ from: 7 + i * 7, to: 13 + i * 7, name: `Gobo ${i + 1}` })),
        { from: 49, to: 55, img: null, name: 'Open' }, ...Array.from({ length: 6 }, (_, i) => ({ from: 56 + i * 7, to: 62 + i * 7, name: `Gobo ${i + 1} blackout` })),
        ...Array.from({ length: 6 }, (_, i) => ({ from: 98 + i * 21, to: 118 + i * 21, name: `Gobo ${i + 1} shake` })),
        { from: 224, to: 239, name: 'Forward wheel spin' }, { from: 240, to: 255, name: 'Reverse wheel spin' }],
      // vast gobowiel (p.24): index 0–55, met blackout 56–111, shake 112–223, wielspin 224–255
      gobo2: [
        { from: 0, to: 6, img: null, name: 'Open' }, ...Array.from({ length: 7 }, (_, i) => ({ from: 7 + i * 7, to: 13 + i * 7, name: `Fixed gobo ${i + 1}` })),
        { from: 56, to: 62, img: null, name: 'Open' }, ...Array.from({ length: 7 }, (_, i) => ({ from: 63 + i * 7, to: 69 + i * 7, name: `Fixed gobo ${i + 1} blackout` })),
        ...Array.from({ length: 7 }, (_, i) => ({ from: 112 + i * 16, to: 127 + i * 16, name: `Fixed gobo ${i + 1} shake` })),
        { from: 224, to: 239, name: 'Forward wheel spin' }, { from: 240, to: 255, name: 'Reverse wheel spin' }],
      // gobo-rotatie: functiekanaal kiest stand (0–15), rechtsom (16–31) of linksom (32–47); de waarde is dan hoek of snelheid
      goboRotFnMap: [[0, 15, 'index'], [16, 31, 'cw'], [32, 47, 'ccw'], [48, 63, 'cw'], [64, 79, 'cw'], [80, 95, 'ccw'], [96, 111, 'ccw']],
      goboRotMode: 'index',
      prismMap: [{ from: 0, to: 3, facets: 0 }, { from: 4, to: 255, facets: 3 }],
      prismSpin: [[4, 127, 1], [128, 131, 0], [132, 255, -1]],
      beam: { min: 5, max: 50 },
      exact: true,
    };
    return spot('prolights-luma1500sh', 'Prolights', 'Luma 1500SH', { width: 450, height: 760, depth: 300, weight: 37, power: 650, lamp: '440 W wit LED', cct: 6500, lumens: 20000, lensMin: 5, lensMax: 50, panMax: 540, tiltMax: 267 }, [
      // 37 kanalen precies zoals de Hog-bibliotheek (ETC Fixture Library Hub): dimmer op 8,
      // 21 = Prism/Frost, 22 = prisma-rotatie
      // 22 = prisma-rotatie met de bereiken uit de handleiding: 0–3 stop, 4–127 rechtsom langzaam→snel,
      // 128–131 stop, 132–255 linksom langzaam→snel
      { name: '37 Ch (STD)', channels: C(...std.slice(0, 20), ['prism', 'Prism / Frost'], ['prismRot', 'Prism rotation'], ...std.slice(22)), ...common, prismSpin: undefined,
        prismMap: [{ from: 0, to: 7, facets: 0 }, { from: 8, to: 255, facets: 3 }],
        prismRotMap: [[0, 3, 'stop', 0], [4, 127, 'cw', 0], [128, 131, 'stop', 0], [132, 255, 'ccw', 0]] },
      { name: '38 Ch (EXT)', channels: C(...ext), ...common },
    ]);
  })(),
  spot('prolights-astrahybrid330', 'Prolights', 'Astra Hybrid330', { width: 390, height: 590, depth: 280, weight: 20.5, power: 500, lamp: 'Osram Sirius HRI 330 W', cct: 7800, lumens: 13000, lensMin: 2.5, lensMax: 40, panMax: 540, tiltMax: 270 }, [
    { name: '22 kanalen (≈)', channels: C('colorWheel', ['gobo', 'Fixed gobo'], ['gobo', 'Rotating gobo'], 'goboRot', 'prism', ['prism', 'Prism rotation'], ['prism', 'Prism 2'], 'frost', 'focus', 'zoom', 'iris', 'shutter', 'intensity', 'pan', 'panFine', 'tilt', 'tiltFine', 'speed', ['none', 'Effects'], ['none', 'Lamp control'], 'control', ['none', 'Reserved']), shutterMap: SH_SPOT, wheel: WHEEL10, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astrahybrid420', 'Prolights', 'Astra Hybrid420', { width: 430, height: 650, depth: 300, weight: 26, power: 650, lamp: 'Ushio 420 W', cct: 7500, lumens: 17000, lensMin: 1.8, lensMax: 42, panMax: 540, tiltMax: 270 }, [
    { name: '26 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'cyan', 'magenta', 'yellow', 'ctc', 'colorWheel', ['gobo', 'Fixed gobo'], ['gobo', 'Rotating gobo'], 'goboRot', 'prism', ['prism', 'Prism rotation'], ['prism', 'Prism 2'], 'frost', 'iris', 'focus', 'zoom', ['none', 'Effects'], ['none', 'Lamp control'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL10, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astrahybrid260ip', 'Prolights', 'Astra Hybrid260IP', { width: 400, height: 620, depth: 300, weight: 27, power: 450, lamp: '260 W laser-fosfor', lumens: 10000, lensMin: 2, lensMax: 40, panMax: 540, tiltMax: 270 }, [
    { name: '24 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'cyan', 'magenta', 'yellow', 'colorWheel', ['gobo', 'Fixed gobo'], ['gobo', 'Rotating gobo'], 'goboRot', 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', ['none', 'Effects'], 'control', ['none', 'Reserved']), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astrabeam260ip', 'Prolights', 'Astra Beam260IP', { width: 380, height: 590, depth: 290, weight: 24, power: 450, lamp: '260 W', lumens: 9000, lensMin: 2, lensMax: 2, panMax: 540, tiltMax: 270 }, [
    { name: '18 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'colorWheel', 'gobo', 'prism', ['prism', 'Prism rotation'], ['prism', 'Prism 2'], 'frost', 'focus', ['none', 'Effects'], ['none', 'Lamp control'], 'control', ['none', 'Reserved']), shutterMap: SH_SPOT, wheel: WHEEL10, gobo: FIX_GOBOS },
  ], { kind: 'moving-beam' }),
  spot('prolights-astraprofile400', 'Prolights', 'Astra Profile400', { width: 380, height: 600, depth: 260, weight: 22, power: 450, lamp: '400 W LED', lumens: 14000, lensMin: 6, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '34 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'cyan', 'magenta', 'yellow', 'ctc', 'colorWheel', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', ...BLADES(), ['none', 'Framing rotation'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astraprofile600ip', 'Prolights', 'Astra Profile600IP', { width: 450, height: 720, depth: 330, weight: 37, power: 800, lamp: '600 W LED', lumens: 26000, lensMin: 6, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '36 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'CRI'], 'colorWheel', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], 'frost', 'iris', 'focus', 'zoom', ...BLADES(), ['none', 'Framing rotation'], ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astraprofile900', 'Prolights', 'Astra Profile900', { width: 480, height: 760, depth: 340, weight: 39, power: 1100, lamp: '900 W LED', lumens: 40000, lensMin: 6, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '38 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'CRI'], 'colorWheel', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], ['prism', 'Prism 2'], 'frost', ['frost', 'Frost 2'], 'iris', 'focus', 'zoom', ...BLADES(), ['none', 'Framing rotation'], ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astraprofile900hq', 'Prolights', 'Astra Profile900HQ', { width: 480, height: 760, depth: 340, weight: 39, power: 1100, lamp: '900 W LED hoge CRI', lumens: 32000, lensMin: 6, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '38 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'cyan', 'magenta', 'yellow', 'ctc', ['none', 'CRI'], 'colorWheel', ['gobo', 'Rotating gobo'], 'goboRot', ['gobo', 'Fixed gobo'], ['none', 'Animation wheel'], 'prism', ['prism', 'Prism rotation'], ['prism', 'Prism 2'], 'frost', ['frost', 'Frost 2'], 'iris', 'focus', 'zoom', ...BLADES(), ['none', 'Framing rotation'], ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-astrawash7pix', 'Prolights', 'Astra Wash7Pix', { width: 280, height: 380, depth: 200, weight: 7.5, power: 300, lamp: '7 × 40 W RGBW LED', lumens: 5500, lensMin: 4, lensMax: 60, panMax: 540, tiltMax: 270 }, [
    { name: '16 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'red', 'green', 'blue', 'white', 'ctc', 'zoom', ['none', 'Effects'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  spot('prolights-astrawash19pix', 'Prolights', 'Astra Wash19Pix', { width: 400, height: 470, depth: 260, weight: 15, power: 800, lamp: '19 × 40 W RGBW LED', lumens: 14000, lensMin: 4, lensMax: 55, panMax: 540, tiltMax: 270 }, [
    { name: '17 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'red', 'green', 'blue', 'white', 'ctc', 'zoom', ['none', 'Pixel effects'], ['none', 'Effect speed'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  spot('prolights-astrawash37pix', 'Prolights', 'Astra Wash37Pix', { width: 470, height: 520, depth: 290, weight: 22, power: 1000, lamp: '37 × 25 W RGBW LED', lumens: 18000, lensMin: 5, lensMax: 55, panMax: 540, tiltMax: 270 }, [
    { name: '17 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'red', 'green', 'blue', 'white', 'ctc', 'zoom', ['none', 'Pixel effects'], ['none', 'Effect speed'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  spot('prolights-jetspot4z', 'Prolights', 'Jet Spot4Z', { width: 260, height: 410, depth: 200, weight: 9, power: 150, lamp: '100 W LED', lumens: 3200, lensMin: 12, lensMax: 30, panMax: 540, tiltMax: 270 }, [
    { name: '16 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'colorWheel', 'gobo', 'goboRot', 'prism', ['prism', 'Prism rotation'], 'focus', 'zoom', ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-jethybrid200', 'Prolights', 'Jet Hybrid200', { width: 300, height: 470, depth: 230, weight: 13, power: 280, lamp: '200 W LED', lumens: 6000, lensMin: 2, lensMax: 35, panMax: 540, tiltMax: 270 }, [
    { name: '18 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'colorWheel', ['gobo', 'Fixed gobo'], ['gobo', 'Rotating gobo'], 'goboRot', 'prism', ['prism', 'Prism rotation'], 'frost', 'focus', 'zoom', ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-jetprofile300lt', 'Prolights', 'Jet Profile300LT', { width: 340, height: 560, depth: 250, weight: 19, power: 400, lamp: '300 W LED', lumens: 9000, lensMin: 5, lensMax: 36, panMax: 540, tiltMax: 270 }, [
    { name: '26 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'cyan', 'magenta', 'yellow', 'ctc', 'colorWheel', 'gobo', 'goboRot', 'prism', 'frost', 'iris', 'focus', 'zoom', ['none', 'Blade 1'], ['none', 'Blade 2'], ['none', 'Blade 3'], ['none', 'Blade 4'], ['none', 'Framing rotation'], ['none', 'Effects'], 'control'), shutterMap: SH_SPOT, wheel: WHEEL8, gobo: ROT_GOBOS },
  ]),
  spot('prolights-pixiebeam', 'Prolights', 'Pixie Beam', { width: 180, height: 290, depth: 150, weight: 4.5, power: 90, lamp: '60 W RGBW LED', lumens: 1200, lensMin: 4, lensMax: 4, panMax: 540, tiltMax: 360 }, [
    { name: '13 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'shutter', 'red', 'green', 'blue', 'white', ['none', 'Effects'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-beam' }),
  spot('prolights-panoramaipwash', 'Prolights', 'PanoramaIP Wash', { width: 450, height: 480, depth: 300, weight: 19, power: 700, lamp: '19 × 40 W RGBW LED', lumens: 13000, lensMin: 6, lensMax: 50, panMax: 540, tiltMax: 270 }, [
    { name: '16 kanalen (≈)', channels: C('pan', 'panFine', 'tilt', 'tiltFine', 'speed', 'intensity', 'intensityFine', 'shutter', 'red', 'green', 'blue', 'white', 'ctc', 'zoom', ['none', 'Effects'], 'control'), shutterMap: SH_LED },
  ], { kind: 'moving-wash' }),
  { id: 'rv-prolights-astrablade100ip', source: 'rigview', manufacturer: 'Prolights', name: 'Astra Blade100IP', category: 'Bar', kind: 'led-bar', physical: { width: 1000, height: 260, depth: 170, weight: 12, power: 150, lamp: 'RGB + WW LED', lumens: 3000, lensMin: 4, lensMax: 40 },
    modes: [{ name: '10 kanalen (≈)', channels: C('intensity', 'intensityFine', 'shutter', 'red', 'green', 'blue', 'white', 'zoom', ['tilt', 'Tilt'], 'control') }] },
  { id: 'rv-prolights-smartbatplus', source: 'rigview', manufacturer: 'Prolights', name: 'Smartbat Plus (accu)', category: 'Color Changer', kind: 'led-par', physical: { width: 170, height: 210, depth: 170, weight: 3.4, power: 40, lamp: 'RGBW LED (accu)', lumens: 900, lensMin: 18, lensMax: 18 },
    modes: [{ name: '6 kanalen (≈)', channels: C('red', 'green', 'blue', 'white', 'intensity', 'shutter'), shutterMap: SH_LED }] },
  { id: 'rv-prolights-eclprofilect', source: 'rigview', manufacturer: 'Prolights', name: 'EclProfile CT+', category: 'Profile', kind: 'profile', physical: { width: 300, height: 450, depth: 700, weight: 11, power: 300, lamp: '250 W variabel wit LED', lumens: 9000, lensMin: 19, lensMax: 50 },
    modes: [{ name: '4 kanalen (≈)', channels: C('intensity', 'intensityFine', 'ctc', 'shutter'), shutterMap: SH_LED }] },
  { id: 'rv-prolights-sunblast', source: 'rigview', manufacturer: 'Prolights', name: 'Sunblast 1000 (strobe)', category: 'Strobe', kind: 'strobe', physical: { width: 500, height: 200, depth: 150, weight: 8, power: 600, lamp: 'LED strobe', lumens: 30000, lensMin: 100, lensMax: 100 },
    modes: [{ name: '4 kanalen (≈)', channels: C('intensity', 'shutter', ['none', 'Strobe duration'], ['none', 'Effects']), shutterMap: SH_LED }] },
];
