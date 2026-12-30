// DMX-engine in het venster: houdt universes bij en vertaalt DMX naar lichtstatus per fixture.
import { wheelColor, wheelGobo, goboChoices, prismState, goboShake } from './wheels.js';
import { rotFromMap } from './capParse.js';
import { state, getType, emit } from './store.js';
import { cctToRgb, isMoving } from './library.js';

export const universes = new Map(); // rigview-universe (1-based) -> { data: Uint8Array, last: ms, proto, from }
export const dmxStatus = { connected: false, artnetRate: 0, sacnRate: 0, sources: [], errors: [] };
const LIVE_TIMEOUT = 3000;

// Haakjes voor de DMX-opname (core/dmxRecorder.js):
// tap.record(universe, data, proto) krijgt elk binnenkomend frame; tap.block = live invoer negeren (tijdens afspelen).
export const tap = { record: null, block: false };

export function ingestFrames(frames, { playback = false } = {}) {
  if (tap.block && !playback) return;
  const zero = state.doc?.settings?.artnetZeroBased !== false;
  const now = performance.now();
  for (const f of frames) {
    const uni = f.proto === 'artnet' ? f.universe + (zero ? 1 : 0) : f.universe;
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    universes.set(uni, { data, last: now, proto: f.proto, from: f.from });
    if (tap.record && !playback) tap.record(uni, data, f.proto);
  }
  emit('dmx-frames');
}

export function isUniverseLive(u) {
  const e = universes.get(u);
  return !!e && performance.now() - e.last < LIVE_TIMEOUT;
}

export function liveUniverses() {
  return [...universes.keys()].filter(isUniverseLive).sort((a, b) => a - b);
}

const hexToRgb = (h) => {
  const n = parseInt((h || '#ffffff').slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

function shutterState(type, v, t) {
  const map = type.shutterMap || [[0, 255, 'open']];
  for (const [a, b, kind] of map) {
    if (v >= a && v <= b) {
      if (kind === 'open') return 1;
      if (kind === 'closed') return 0;
      if (kind === 'strobe') {
        const hz = 1 + ((v - a) / Math.max(1, b - a)) * 19;
        return (t * hz) % 1 < 0.25 ? 1 : 0;
      }
    }
  }
  return 1;
}

// Rotatiekanaal (gobo/prisma): 0–127 index (vaste hoek), 128–189 draaien snel→langzaam,
// 190–193 stop, 194–255 andere richting langzaam→snel. spin in rad/s.
function rotChannel(val) {
  const MAX = 7; // ±1 omwenteling per seconde op het snelst
  if (val < 128) return { spin: 0, index: (val / 127) * Math.PI * 2 };
  if (val <= 189) return { spin: MAX * (0.08 + 0.92 * (189 - val) / 61), index: null };
  if (val <= 193) return { spin: 0, index: null };
  return { spin: -MAX * (0.08 + 0.92 * (val - 194) / 61), index: null };
}

// hoe lang (s) staat de shutter van deze fixture al 'dicht' op dezelfde waarde
const closedSince = new Map();
function closedFor(obj, val, closed) {
  const now = performance.now() / 1000;
  if (!closed) { closedSince.delete(obj.id); return 0; }
  const c = closedSince.get(obj.id);
  if (!c || c.val !== val) { closedSince.set(obj.id, { val, t: now }); return 0; }
  return now - c.t;
}

// Basiskleur voor een fixture zonder kleurkanalen (gel / kleurtemperatuur)
function baseColor(type, obj) {
  if (obj.gel && obj.gel !== '#ffffff') return hexToRgb(obj.gel);
  return cctToRgb(type.cct || 5600);
}

// ---------- pan/tilt: tafel ↔ zaal ----------
// Tafelgraden (0 = midden, zoals op de Hog) → stand in RigView: omkeren en verschuiving (lamp gedraaid opgehangen).
export function deskToStage(obj, pan, tilt) {
  return { pan: pan * (obj.panInvert ? -1 : 1) + (obj.panOffset || 0), tilt: tilt * (obj.tiltInvert ? -1 : 1) + (obj.tiltOffset || 0) };
}
export function stageToDesk(obj, pan, tilt) {
  return { pan: (pan - (obj.panOffset || 0)) * (obj.panInvert ? -1 : 1), tilt: (tilt - (obj.tiltOffset || 0)) * (obj.tiltInvert ? -1 : 1) };
}
// Startpositie: waar de lamp staat zonder tafel (de 'Default' van de Hog), in tafelgraden opgeslagen
export const homeOf = (obj) => deskToStage(obj, obj.homePan || 0, obj.homeTilt || 0);

const out = { intensity: 0, color: [1, 1, 1], pan: 0, tilt: 0, beam: 20, live: false, gobo: null, gobo2: null, goboSpin: 0, prism: false, prismFacets: 0, prismLinear: false, prismSpin: 0, iris: 1, frost: 0, focus: null };

// Geeft een (hergebruikt) object terug: intensity 0..1, color rgb 0..1, pan/tilt in graden, beam in graden
// kleurkanalen die per kop/cel herhaald worden (bv. Compar Kit JR 18 kanalen: R G B W × 4)
const CELL_ATTRS = new Set(['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow']);

// cell: welke kop (0, 1, 2, ...) bij een lamp met meerdere losse koppen; null = gewone lamp
export function fixtureOutput(obj, timeSec, cell = null) {
  const type = getType(obj.typeId);
  const uni = obj.universe && universes.get(obj.universe);
  const live = !!(uni && obj.address && performance.now() - uni.last < LIVE_TIMEOUT && !state.doc.settings.ignoreLive);
  const moving = isMoving(type);
  out.live = live;

  if (!live) {
    const p = obj.preview || {};
    const design = state.doc.settings.designLight;
    out.intensity = p.intensity != null ? p.intensity : (design ? 1 : 0);
    out.color = p.color ? hexToRgb(p.color) : baseColor(type, obj);
    const hm = moving ? homeOf(obj) : null;
    out.pan = moving ? (p.pan ?? hm.pan) : 0;
    out.tilt = moving ? (p.tilt ?? hm.tilt) : 0;
    const z = p.zoom != null ? p.zoom : 0.5;
    out.beam = type.beam.min + (type.beam.max - type.beam.min) * z;
    // preview-gobo: index in de gobolijst van het type (Programmer)
    out.gobo = p.gobo != null ? (goboChoices(type)[p.gobo] || null) : null;
    out.goboSpin = p.goboSpin || 0;
    out.goboShake = 0;
    out.gobo2 = null;
    out.prism = !!p.prism && type.channels.some((c) => c.attr === 'prism');
    out.prismFacets = out.prism ? (p.prismFacets || 3) : 0;
    out.prismLinear = !!p.prismLinear;
    out.prismSpin = out.prism ? 0.25 : 0;
    out.prismIndex = null;
    out.goboIndex = null;
    out.blades = null;
    out.anim = !!p.anim;
    out.animSpeed = p.anim ? 0.08 : 0;
    out.iris = p.iris != null ? p.iris : 1;
    out.frost = p.frost || 0;
    out.focus = null;
    return out;
  }

  const d = uni.data;
  const base = obj.address - 1;
  const chs = type.channels;
  const v = {};
  let dims = null; // alle dimmerkanalen (master + per cel)
  let bl = null; // framing
  // per kop: van herhaalde kleurkanalen alleen het kanaal van deze kop nemen
  let cellPick = null;
  if (cell != null) { cellPick = {}; chs.forEach((c, i) => { if (CELL_ATTRS.has(c.attr)) (cellPick[c.attr] || (cellPick[c.attr] = [])).push(i); }); }
  for (let i = 0; i < chs.length; i++) {
    let a = chs[i].attr;
    if (cellPick && cellPick[a] && cellPick[a].length > cell && i !== cellPick[a][cell]) continue;
    const lbl = String(chs[i].label || '');
    // kanalen die dezelfde functie delen uit elkaar houden (2e wiel, prismarotatie, lineair prisma)
    // framing-blades: "Blade 1A", "Frame 2 Pos", "Framing shutter 3 Movement", "Blade rotation", ...
    const bm = /(blade|frame|framing\s*shutters?|shaper)\s*(?:up|down|left|right)?\s*([1-4])\s*([ab])?(?![\d-])/i.exec(lbl);
    if (bm && !/fine|strobe/i.test(lbl)) {
      const k = +bm[2] - 1; const val = d[base + i] || 0;
      bl = bl || { a: [null, null, null, null], b: [null, null, null, null], sw: [null, null, null, null], rot: null };
      if (/rot|swivel|angle/i.test(lbl)) bl.sw[k] = val;
      else if (/b/i.test(bm[3] || '')) bl.b[k] = val;
      else bl.a[k] = val;
      continue;
    }
    if (/(blade|frame|framing|shaper|shutters?)\s*(system\s*)?(rot|<>)/i.test(lbl) && !/fine|strobe/i.test(lbl)) {
      bl = bl || { a: [null, null, null, null], b: [null, null, null, null], sw: [null, null, null, null], rot: null };
      bl.rot = d[base + i] || 0; continue;
    }
    if (/anim/i.test(lbl) && !/prism/i.test(lbl) && !/gobo rotating/i.test(lbl)) a = /rot|spin|index|speed|velocity|angle|function|control/i.test(lbl) ? 'animRot' : 'anim';
    else if (a === 'prism' && /rot|spin|index/i.test(lbl)) a = 'prismRot';
    else if (a === 'prism' && v.prism != null && v.prism2 == null) a = 'prism2';
    else if (a === 'gobo' && v.gobo != null && v.gobo2 == null) a = 'gobo2';
    else if (a === 'colorWheel' && v.colorWheel != null && v.colorWheel2 == null) a = 'colorWheel2';
    if (a === 'intensity') { (dims || (dims = [])).push([/master/i.test(lbl), d[base + i] || 0]); }
    if (a === 'none' || v[a] != null) continue;
    v[a] = d[base + i] || 0;
  }
  if (v.prism == null && v.prismRot != null) v.prism = v.prismRot; // één gecombineerd prismakanaal
  const n8 = (x) => x / 255;
  const n16 = (hi, lo) => ((hi << 8) | (lo || 0)) / 65535;

  // Intensiteit
  let I = v.intensity != null ? (v.intensityFine != null ? n16(v.intensity, v.intensityFine) : n8(v.intensity)) : 1;
  if (dims && dims.length > 1) {
    // meerdere dimmers (master + cellen, of RGB- en W-dimmer): master × felste cel
    const m = dims.filter((x) => x[0]), cells = dims.filter((x) => !x[0]);
    const mv = m.length ? n8(m[0][1]) : 1;
    const cv = cells.length ? Math.max(...cells.map((x) => n8(x[1]))) : 1;
    I = mv * cv;
  }
  out.shutterIgnored = false;
  if (v.shutter != null) {
    let sh = shutterState(type, v.shutter, timeSec);
    // Vangnet: dimmer staat open maar het profiel zegt 'shutter dicht' en dat blijft zo → bijna altijd
    // een verschil tussen profiel en console (andere mode/versie). Dan toch licht geven en het melden.
    if (sh === 0 && I > 0.02 && state.doc.settings.shutterGuard !== false && closedFor(obj, v.shutter, true) > 1.2) { sh = 1; out.shutterIgnored = true; }
    else if (sh !== 0) closedFor(obj, v.shutter, false);
    I *= sh;
  }

  // Kleur
  let c;
  if (v.red != null || v.green != null || v.blue != null) {
    const w = v.white != null ? n8(v.white) : 0;
    const am = v.amber != null ? n8(v.amber) : 0;
    const li = v.lime != null ? n8(v.lime) : 0;
    const uv = v.uv != null ? n8(v.uv) : 0;
    c = [
      n8(v.red || 0) + w * 0.95 + am * 1.0 + li * 0.6 + uv * 0.25,
      n8(v.green || 0) + w * 0.9 + am * 0.55 + li * 1.0,
      n8(v.blue || 0) + w * 0.85 + uv * 0.6,
    ];
    const m = Math.max(c[0], c[1], c[2]);
    if (v.intensity == null) I *= Math.min(1, m);
    if (m > 0) c = c.map((x) => x / m); else c = [0, 0, 0];
  } else if (v.cyan != null || v.magenta != null || v.yellow != null) {
    c = [1 - n8(v.cyan || 0), 1 - n8(v.magenta || 0), 1 - n8(v.yellow || 0)];
    const base = cctToRgb(type.cct || 6500);
    c = c.map((x, i) => x * base[i]);
  } else {
    c = baseColor(type, obj);
  }
  if (v.colorWheel != null) {
    const wcol = wheelColor(type, v.colorWheel);
    if (wcol) { const wc = hexToRgb(wcol); c = c.map((x, i) => x * wc[i]); }
  }
  if (v.colorWheel2 != null && type.wheel2) {
    const wcol = wheelColor(type, v.colorWheel2, type.wheel2);
    if (wcol) { const wc = hexToRgb(wcol); c = c.map((x, i) => x * wc[i]); }
  }
  // twee filters na elkaar kunnen heel donker worden: weer op volle kleur brengen (intensiteit blijft)
  { const m = Math.max(c[0], c[1], c[2]); if (m > 0 && m < 1) c = c.map((x) => x / m); }
  if (v.ctc != null && v.ctc > 0 && (v.red == null)) {
    const warm = cctToRgb(3000); const k = n8(v.ctc);
    c = c.map((x, i) => x * (1 - k + k * warm[i]));
  }

  // Pan/tilt
  if (moving) {
    const pr = obj.panRange || type.pan || 540, tr = obj.tiltRange || type.tilt || 270;
    const p = v.pan != null ? (v.panFine != null ? n16(v.pan, v.panFine) : n8(v.pan)) : 0.5;
    const t = v.tilt != null ? (v.tiltFine != null ? n16(v.tilt, v.tiltFine) : n8(v.tilt)) : 0.5;
    // Alle kanalen op 0 = de tafel stuurt deze lamp (nog) niet aan. Dan niet tegen de eindstand draaien, maar op de startpositie staan.
    let any = false;
    for (let i = 0; i < chs.length && !any; i++) any = !!d[base + i];
    const st = any ? deskToStage(obj, (p - 0.5) * pr, (t - 0.5) * tr) : homeOf(obj);
    out.pan = st.pan; out.tilt = st.tilt;
  } else { out.pan = 0; out.tilt = 0; }

  // Zoom
  let z = v.zoom != null ? n8(v.zoom) : 0.5;
  if (type.zoomInvert) z = 1 - z;
  out.beam = type.beam.min + (type.beam.max - type.beam.min) * z;

  // Iris (0 = open, vol = klein) en frost (zachte rand, vage gobo). Focus alleen als dat aanstaat.
  out.iris = v.iris != null ? 1 - 0.82 * Math.min(1, n8(v.iris) * 1.05) : 1;
  out.frost = v.frost != null ? (type.frostFrom ? Math.max(0, (v.frost - type.frostFrom) / (255 - type.frostFrom)) : n8(v.frost)) : 0;
  out.focus = v.focus != null && state.doc.settings.simFocus ? n8(v.focus) : null;

  // Gobo: beide gobowielen (bijv. draaiend + vast) – staan ze allebei in, dan zie je ze over elkaar
  out.gobo = null; out.gobo2 = null; out.goboSpin = 0;
  const g1 = v.gobo != null ? wheelGobo(type, v.gobo) : null;
  const g2 = v.gobo2 != null && type.gobo2 ? wheelGobo(type, v.gobo2, type.gobo2) : null;
  out.gobo = g1 || g2; out.gobo2 = g1 && g2 ? g2 : null;
  // shake: gobo schudt heen en weer (snelheid uit de waarde binnen de shake-stand)
  out.goboShake = (g1 ? goboShake(type, v.gobo) : 0) || (g2 ? goboShake(type, v.gobo2, type.gobo2) : 0);
  out.goboIndex = null;
  if (v.goboRot != null && out.gobo) {
    // gangbare indeling: 0–127 stand (index), 128–189 draaien snel→langzaam, 190–193 stop, 194–255 andere kant langzaam→snel
    let r;
    const fn = type.goboRotFnMap && v.goboRotFn != null ? (type.goboRotFnMap.find((x) => v.goboRotFn >= x[0] && v.goboRotFn <= x[1]) || [0, 0, 'index'])[2] : null;
    if (fn === 'cw' || fn === 'ccw') r = { spin: (fn === 'ccw' ? -1 : 1) * 7 * (0.03 + 0.97 * (v.goboRot / 255)), index: null };
    else if (fn === 'index' || type.goboRotMode === 'index') r = { spin: 0, index: (v.goboRot / 255) * Math.PI * 2 };
    else r = (type.goboRotMap && rotFromMap(type.goboRotMap, v.goboRot)) || rotChannel(v.goboRot);
    out.goboSpin = r.spin; out.goboIndex = r.index;
  }
  // Framing: per blade inschuiven aan kant A en B (0 = uit, vol = tot ±90 %), en de hele unit draaien
  out.blades = null;
  if (bl) {
    const A = [], B = []; let any = false;
    for (let k = 0; k < 4; k++) {
      let a = bl.a[k], b = bl.b[k];
      if (b == null) b = a;
      if (a == null) a = b;
      a = a == null ? 0 : n8(a) * 0.95; b = b == null ? 0 : n8(b) * 0.95;
      if (bl.sw[k] != null) { const sk = (n8(bl.sw[k]) - 0.5) * 0.7; const m = (a + b) / 2; a = Math.max(0, m - sk); b = Math.max(0, m + sk); }
      if (a > 0.01 || b > 0.01) any = true;
      A.push(a); B.push(b);
    }
    if (any) out.blades = { a: A, b: B, rot: bl.rot != null ? (n8(bl.rot) - 0.5) * (Math.PI / 2) : 0 };
  }

  // Animatiewiel: in de bundel (waarde > 8) en schuiven met de snelheid van het rotatiekanaal
  out.anim = v.anim != null && v.anim > 8;
  out.animSpeed = 0;
  if (out.anim) {
    const r = v.animRot != null ? rotChannel(v.animRot) : null;
    out.animSpeed = r ? (r.index != null ? 0 : r.spin * 0.04) : (v.anim > 128 ? ((v.anim - 128) / 127) * 0.25 : 0.06);
  }

  // Prisma: aantal facetten uit de prismakaart (GDTF) of standaard 3-facet; 2e prismakanaal = lineair
  out.prism = false; out.prismFacets = 0; out.prismLinear = false; out.prismSpin = 0; out.prismIndex = 0;
  if (v.prism != null) {
    if (!type.prismMap && type.prismRotMap && v.prismRot != null && v.prism === v.prismRot) {
      // alleen een (gecombineerd) prisma-rotatiekanaal: prisma in zodra er een rotatiestand actief is
      out.prismFacets = type.prismRotMap.some((x) => v.prism >= x[0] && v.prism <= x[1]) ? 3 : 0;
    } else { const ps = prismState(type, v.prism); out.prismFacets = ps.facets; out.prismLinear = ps.linear; }
  }
  if (!out.prismFacets && v.prism2 != null && v.prism2 > 20) { out.prismFacets = 4; out.prismLinear = true; }
  out.prism = out.prismFacets > 1;
  if (out.prism) {
    const r = v.prismRot != null ? v.prismRot : (v.prism > 128 && !type.prismMap ? v.prism : null);
    // 0–127 vaste stand, daarboven draaien (eerste helft rechtsom, tweede helft linksom)
    let pr = r == null ? { spin: 0, index: null } : (v.prismRot != null && type.prismRotMap && rotFromMap(type.prismRotMap, v.prismRot)) || rotChannel(r);
    if (type.prismSpin) {
      // prismakanaal met ingebouwde rotatie (bv. 4–127 rechtsom langzaam→snel, 128–131 stop, 132–255 linksom)
      const sp = type.prismSpin.find(([a, b]) => v.prism >= a && v.prism <= b);
      if (sp) {
        const p = (v.prism - sp[0]) / Math.max(1, sp[1] - sp[0]);
        pr = sp[4] === 'index' ? { spin: 0, index: p * Math.PI * 2 } : { spin: sp[2] * 7 * (0.08 + 0.92 * (sp[3] ? 1 - p : p)), index: sp[2] ? null : (pr.index ?? null) };
      }
    }
    out.prismSpin = pr.spin * 0.6;
    out.prismIndex = pr.index;
  }

  out.intensity = Math.max(0, Math.min(1, I));
  out.color = c;
  return out;
}

export function setStatus(s) {
  Object.assign(dmxStatus, s);
  dmxStatus.connected = true;
  emit('dmx-status', dmxStatus);
}
