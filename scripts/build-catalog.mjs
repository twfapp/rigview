// RigView – bouwt de ingebouwde fixturebibliotheek (src/data/fixture-catalog.json) uit twee open bronnen:
//   • QLC+ fixture library (Apache 2.0) – ± 1700 fixtures, met gobo-afbeeldingen
//   • Open Fixture Library (MIT)        – ± 650 fixtures
// Dubbele fixtures worden samengevoegd (QLC+ heeft voorrang vanwege de gobo's).
// Gebruik: node scripts/build-catalog.mjs <pad-qlcplus> <pad-open-fixture-library>
import fs from 'fs';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';
import { convertOfl } from '../src/io/ofl.js';
import { rotMapFromCaps, prismFromCaps } from '../src/core/capParse.js';

const [qlcRoot, oflRoot] = process.argv.slice(2);
if (!qlcRoot || !oflRoot) { console.error('gebruik: node scripts/build-catalog.mjs <qlcplus> <open-fixture-library>'); process.exit(1); }
const here = path.dirname(new URL(import.meta.url).pathname);
const outFile = path.join(here, '..', 'src', 'data', 'fixture-catalog.json');
const goboOut = path.join(here, '..', 'public', 'gobos');

const norm = (t) => String(t || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const num = (v, d = null) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

// ---------- QLC+ ----------
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', textNodeName: '#text', isArray: (n) => ['Channel', 'Capability', 'Mode', 'Head'].includes(n) });

const PRESET = {
  PositionPan: 'pan', PositionPanFine: 'panFine', PositionTilt: 'tilt', PositionTiltFine: 'tiltFine',
  IntensityMasterDimmer: 'intensity', IntensityDimmer: 'intensity', IntensityMasterDimmerFine: 'intensityFine', IntensityDimmerFine: 'intensityFine',
  IntensityRed: 'red', IntensityGreen: 'green', IntensityBlue: 'blue', IntensityWhite: 'white', IntensityAmber: 'amber',
  IntensityUV: 'uv', IntensityLime: 'lime', IntensityCyan: 'cyan', IntensityMagenta: 'magenta', IntensityYellow: 'yellow',
  IntensityWarmWhite: 'white', IntensityColdWhite: 'white', IntensityIndigo: 'none',
  BeamZoomSmallBig: 'zoom', BeamZoomBigSmall: 'zoom', BeamZoomFine: 'none', BeamFocusNearFar: 'focus', BeamFocusFarNear: 'focus',
  ShutterStrobeSlowFast: 'shutter', ShutterStrobeFastSlow: 'shutter', ShutterIrisMinToMax: 'iris', ShutterIrisMaxToMin: 'iris',
  SpeedPanTiltFastSlow: 'speed', SpeedPanTiltSlowFast: 'speed', ColorWheelFine: 'none', ColorCTOMixer: 'ctc', ColorCTBMixer: 'ctc', ColorCTCMixer: 'ctc',
  GoboWheelFine: 'none', GoboIndexFine: 'none', PrismRotationSlowFast: 'prism', PrismRotationFastSlow: 'prism',
};
const COLOR_WORDS = [['red', 'red'], ['green', 'green'], ['blue', 'blue'], ['white', 'white'], ['amber', 'amber'], ['uv', 'uv'], ['lime', 'lime'], ['cyan', 'cyan'], ['magenta', 'magenta'], ['yellow', 'yellow']];

function qlcAttr(ch) {
  if (ch.Preset && PRESET[ch.Preset]) return PRESET[ch.Preset];
  if (ch.Preset && /^Intensity.*Fine$/.test(ch.Preset)) return 'none';
  const g = ch.Group?.['#text'] ?? ch.Group;
  const byte = String(ch.Group?.Byte ?? '0');
  const name = String(ch.Name || '').toLowerCase();
  switch (g) {
    case 'Pan': return byte === '1' ? 'panFine' : 'pan';
    case 'Tilt': return byte === '1' ? 'tiltFine' : 'tilt';
    case 'Intensity': {
      const c = String(ch.Colour || '').toLowerCase();
      for (const [w, a] of COLOR_WORDS) if (c === w || (!c && new RegExp(`\\b${w}\\b`).test(name))) return byte === '1' ? 'none' : a;
      if (c && c !== 'generic') return 'none';
      return byte === '1' ? 'intensityFine' : (/dimmer|intensity|master/.test(name) || !c ? 'intensity' : 'none');
    }
    case 'Colour':
      if (/cyan/.test(name)) return 'cyan';
      if (/magenta/.test(name)) return 'magenta';
      if (/yellow/.test(name)) return 'yellow';
      if (/cto|ctc|ctb|temp/.test(name)) return 'ctc';
      if (/time|speed|fine|rotat|spin|scroll|effect|fx|function|mode\b/.test(name)) return 'none';
      return byte === '1' ? 'none' : 'colorWheel';
    case 'Gobo':
      if (/time|speed|fine|function|mode\b/.test(name)) return 'none';
    {
      // selectiewiel ("Rotating gobo wheel" kiest óók gobo's) vs. rotatie/indexering
      const caps = arr(ch.Capability);
      const goboLike = caps.filter((c) => /^Gobo(Shake)?Macro$/.test(c.Preset || '') || /\.(svg|png|jpe?g)$/i.test(c.Res1 || c.Res || '') || /^\s*(gobo|static|image|pattern)\s*\d+|^\s*(open|hole)\b/i.test(String(c['#text'] ?? ''))).length;
      if (goboLike >= 2 || /wheel|select/.test(name)) return byte === '1' ? 'none' : 'gobo';
      return /rot|index|spin/.test(name) ? 'goboRot' : (byte === '1' ? 'none' : 'gobo');
    }
    case 'Shutter': return /iris/.test(name) ? 'iris' : 'shutter';
    case 'Beam':
      if (/zoom/.test(name)) return 'zoom';
      if (/focus/.test(name)) return 'focus';
      if (/iris/.test(name)) return 'iris';
      if (/frost/.test(name)) return 'frost';
      return 'none';
    case 'Prism': return 'prism';
    case 'Speed': return /gobo/.test(name) && /rot|index/.test(name) && !/fine/.test(name) ? 'goboRot' : /prism/.test(name) && /rot|index/.test(name) ? 'prism' : 'speed';
    case 'Maintenance': return 'control';
    default: return 'none';
  }
}

const usedGobos = new Set();

function capsOf(ch) {
  return arr(ch.Capability).map((c) => ({ min: num(c.Min, 0), max: num(c.Max, 255), preset: c.Preset || '', res1: c.Res1 || c.Res || '', res2: c.Res2 || '', text: String(c['#text'] ?? '') }));
}

function shutterMapOf(ch) {
  const caps = capsOf(ch);
  if (!caps.length) return null;
  const out = caps.map((c) => {
    const p = c.preset, t = c.text.toLowerCase();
    let kind = 'open';
    if (p === 'ShutterOpen') kind = 'open';
    else if (p === 'ShutterClose') kind = 'closed';
    else if (/Strobe|Pulse|Ramp/.test(p)) kind = 'strobe';
    // tekst: eerst 'open'-varianten ("No strobe", "Strobe off", "Shutter open") – die bevatten vaak ook 'strobe'
    // los "Off" op een strobekanaal = strobe uit = licht aan
    else if (/no strobe|strobe off|strobe open|without strobe|no function|not used|shutter open|\bopen\b|\bon\b|full|^\s*(off|none|no effect|default)\s*$/.test(t)) kind = 'open';
    else if (/close|blackout|black out|(shutter|lamp|led|light|output) off/.test(t)) kind = 'closed';
    else if (/strobe|pulse|ramp|random|flash|lightning|burst|thunder/.test(t)) kind = 'strobe';
    return [c.min, c.max, kind];
  });
  if (out.length === 1 && out[0][2] === 'strobe') return [[0, 9, 'open'], [10, 255, 'strobe']];
  return out;
}

function wheelOf(ch) {
  // alle slots bewaren; kleur uit de kleurcode, anders uit de naam (RigView leest namen bij het afspelen)
  const out = [];
  for (const c of capsOf(ch)) {
    const hex = /^#[0-9a-f]{6}$/i.test(c.res1) ? c.res1.toLowerCase() : null;
    out.push({ from: c.min, to: c.max, color: hex || undefined, name: c.text });
  }
  return out.length ? out : null;
}

function goboOf(ch) {
  // alle slots bewaren; afbeelding als QLC+ die heeft, anders naam ("Gobo 3") → standaardgobo bij afspelen
  const out = [];
  for (const c of capsOf(ch)) {
    const isImg = c.res1 && /\.(svg|png|jpg)$/i.test(c.res1);
    const open = /open\.svg$/i.test(c.res1) || (/^\s*open\b/i.test(c.text) && !/\//.test(c.text));
    if (isImg && !open) usedGobos.add(c.res1);
    out.push({ from: c.min, to: c.max, img: isImg && !open ? c.res1 : null, name: c.text, shake: c.preset === 'GoboShakeMacro' || undefined });
  }
  return out.length ? out : null;
}

function kindOf(type, chans, beamMax) {
  const has = (a) => chans.some((c) => c[0] === a);
  if (type === 'Moving Head' || type === 'Scanner') {
    if (!(has('pan') && has('tilt'))) return has('red') ? 'led-par' : 'par';
    if (beamMax && beamMax <= 6) return 'moving-beam';
    return has('gobo') || has('colorWheel') || has('cyan') ? 'moving-spot' : 'moving-wash';
  }
  if (/LED Bar/.test(type)) return 'led-bar';
  if (type === 'Strobe') return 'strobe';
  if (type === 'Dimmer') return 'par';
  return has('red') || has('cyan') ? 'led-par' : 'par';
}

function physOf(p, base = {}) {
  if (!p) return base;
  const out = { ...base };
  if (p.Dimensions) { out.width = num(p.Dimensions.Width, out.width); out.height = num(p.Dimensions.Height, out.height); out.depth = num(p.Dimensions.Depth, out.depth); out.weight = num(p.Dimensions.Weight, out.weight); }
  if (p.Bulb) { out.lumens = num(p.Bulb.Lumens, out.lumens) || out.lumens; out.cct = num(p.Bulb.ColourTemperature, out.cct) || out.cct; out.lamp = p.Bulb.Type || out.lamp; }
  if (p.Lens) { out.lensMin = num(p.Lens.DegreesMin, out.lensMin); out.lensMax = num(p.Lens.DegreesMax, out.lensMax); }
  if (p.Focus) { out.panMax = num(p.Focus.PanMax, out.panMax); out.tiltMax = num(p.Focus.TiltMax, out.tiltMax); }
  if (p.Technical) out.power = num(p.Technical.PowerConsumption, out.power);
  return out;
}

const SKIP_TYPES = new Set(['Smoke', 'Hazer', 'Fan', 'Laser', 'Other']);
const catalog = [];
const seen = new Map();
let qlcCount = 0;
const qlcDir = path.join(qlcRoot, 'resources', 'fixtures');
for (const man of fs.readdirSync(qlcDir)) {
  const mdir = path.join(qlcDir, man);
  if (!fs.statSync(mdir).isDirectory() || man === 'scripts') continue;
  for (const f of fs.readdirSync(mdir).filter((x) => x.endsWith('.qxf'))) {
    let fd;
    try { fd = parser.parse(fs.readFileSync(path.join(mdir, f), 'utf8')).FixtureDefinition; } catch (e) { continue; }
    if (!fd || SKIP_TYPES.has(fd.Type)) continue;
    const chMap = new Map(arr(fd.Channel).map((c) => [c.Name, c]));
    const basePhys = physOf(fd.Physical);
    const modes = [];
    for (const m of arr(fd.Mode)) {
      const names = arr(m.Channel).map((c) => (typeof c === 'object' ? c['#text'] : c));
      if (!names.length) continue;
      const phys = physOf(m.Physical, basePhys);
      const chans = []; let shutterMap = null, wheel = null, gobo = null, gobo2 = null, zoomInvert = false, goboRotMap = null, prismMap = null, prismSpin = null, prismRotMap = null;
      for (const n of names) {
        const ch = chMap.get(n);
        if (!ch) { chans.push(['none', String(n)]); continue; }
        const a = qlcAttr(ch);
        chans.push([a, String(n)]);
        if (a === 'shutter' && !shutterMap) shutterMap = shutterMapOf(ch);
        if (a === 'colorWheel' && !wheel) wheel = wheelOf(ch);
        if (a === 'gobo') { if (!gobo) gobo = goboOf(ch); else if (!gobo2) gobo2 = goboOf(ch); }
        if (a === 'zoom' && ch.Preset === 'BeamZoomBigSmall') zoomInvert = true;
        if (a === 'goboRot' && !goboRotMap) goboRotMap = rotMapFromCaps(capsOf(ch));
        if (a === 'prism') {
          const isRot = /rot|spin|index/i.test(String(n));
          if (isRot && !prismRotMap) prismRotMap = rotMapFromCaps(capsOf(ch));
          else if (!isRot && !prismMap) { const pr = prismFromCaps(capsOf(ch)); if (pr) { prismMap = pr.map; prismSpin = pr.spin; } }
        }
      }
      modes.push({ name: String(m.Name), channels: chans, shutterMap: shutterMap || undefined, wheel: wheel || undefined, gobo: gobo || undefined, gobo2: gobo2 || undefined, zoomInvert: zoomInvert || undefined, goboRotMap: goboRotMap || undefined, prismMap: prismMap || undefined, prismSpin: prismSpin || undefined, prismRotMap: prismRotMap || undefined, phys });
    }
    if (!modes.length) continue;
    const p = modes[0].phys;
    const entry = {
      id: `qlc-${norm(fd.Manufacturer)}-${norm(fd.Model)}`,
      source: 'qlc', manufacturer: String(fd.Manufacturer), name: String(fd.Model), category: String(fd.Type),
      kind: kindOf(fd.Type, modes[0].channels, p.lensMax), physical: p, modes,
    };
    const key = norm(entry.manufacturer) + '|' + norm(entry.name);
    if (seen.has(key)) continue;
    seen.set(key, entry);
    catalog.push(entry);
    qlcCount++;
  }
}

// ---------- Open Fixture Library ----------
let oflCount = 0;
const oflDir = path.join(oflRoot, 'fixtures');
const mans = JSON.parse(fs.readFileSync(path.join(oflDir, 'manufacturers.json'), 'utf8'));
for (const man of fs.readdirSync(oflDir)) {
  const mdir = path.join(oflDir, man);
  if (!fs.statSync(mdir).isDirectory()) continue;
  for (const f of fs.readdirSync(mdir).filter((x) => x.endsWith('.json'))) {
    let fx = JSON.parse(fs.readFileSync(path.join(mdir, f), 'utf8'));
    let realMan = man;
    if (fx.redirectTo) {
      const t = path.join(oflDir, `${fx.redirectTo}.json`);
      if (!fs.existsSync(t)) continue;
      const nm = fx.name; realMan = fx.redirectTo.split('/')[0];
      fx = { ...JSON.parse(fs.readFileSync(t, 'utf8')), name: nm };
    }
    const manufacturer = mans[man]?.name || man;
    const key = norm(manufacturer) + '|' + norm(fx.name);
    if (seen.has(key)) continue;
    let types;
    try { types = convertOfl(fx, manufacturer, `fixtures/${man}/${f}`); } catch (e) { continue; }
    const ph = fx.physical || {};
    const physical = {
      width: ph.dimensions?.[0], height: ph.dimensions?.[1], depth: ph.dimensions?.[2], weight: ph.weight, power: ph.power,
      lumens: ph.bulb?.lumens, cct: ph.bulb?.colorTemperature, lamp: ph.bulb?.type, lensMin: ph.lens?.degreesMinMax?.[0], lensMax: ph.lens?.degreesMinMax?.[1],
      panMax: types[0].pan, tiltMax: types[0].tilt,
    };
    const entry = {
      id: `ofl-${norm(manufacturer)}-${norm(fx.name)}`, source: 'ofl', manufacturer, name: fx.name, category: (fx.categories || []).join(', '),
      kind: types[0].kind, physical,
      modes: types.map((t) => ({ name: t.name.split(' · ').pop(), channels: t.channels.map((c) => [c.attr, c.label]), shutterMap: t.shutterMap, wheel: t.wheel, zoomInvert: t.zoomInvert || undefined, beam: t.beam, goboRotMap: t.goboRotMap, prismMap: t.prismMap, prismSpin: t.prismSpin, prismRotMap: t.prismRotMap })),
    };
    seen.set(key, entry);
    catalog.push(entry);
    oflCount++;
  }
}

catalog.sort((a, b) => (a.manufacturer + ' ' + a.name).localeCompare(b.manufacturer + ' ' + b.name));

// ---------- gobo-afbeeldingen meenemen ----------
fs.rmSync(goboOut, { recursive: true, force: true });
let goboCount = 0;
for (const g of usedGobos) {
  const src = path.join(qlcRoot, 'resources', 'gobos', g);
  if (!fs.existsSync(src)) continue;
  const dst = path.join(goboOut, g);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  goboCount++;
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({
  builtAt: new Date().toISOString(),
  sources: ['QLC+ fixture library (Apache 2.0, qlcplus.org)', 'Open Fixture Library (MIT, open-fixture-library.org)'],
  count: catalog.length, fixtures: catalog,
}));
console.log(`QLC+: ${qlcCount} · OFL extra: ${oflCount} · totaal ${catalog.length} fixtures · ${goboCount} gobo-afbeeldingen`);
