// DMX-engine in het venster: houdt universes bij en vertaalt DMX naar lichtstatus per fixture.
import { wheelColor, wheelGobo, goboChoices } from './wheels.js';
import { state, getType, emit } from './store.js';
import { cctToRgb, isMoving } from './library.js';

export const universes = new Map(); // rigview-universe (1-based) -> { data: Uint8Array, last: ms, proto, from }
export const dmxStatus = { connected: false, artnetRate: 0, sacnRate: 0, sources: [], errors: [] };
const LIVE_TIMEOUT = 3000;

export function ingestFrames(frames) {
  const zero = state.doc?.settings?.artnetZeroBased !== false;
  const now = performance.now();
  for (const f of frames) {
    const uni = f.proto === 'artnet' ? f.universe + (zero ? 1 : 0) : f.universe;
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    universes.set(uni, { data, last: now, proto: f.proto, from: f.from });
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

// Basiskleur voor een fixture zonder kleurkanalen (gel / kleurtemperatuur)
function baseColor(type, obj) {
  if (obj.gel && obj.gel !== '#ffffff') return hexToRgb(obj.gel);
  return cctToRgb(type.cct || 5600);
}

const out = { intensity: 0, color: [1, 1, 1], pan: 0, tilt: 0, beam: 20, live: false, gobo: null, goboSpin: 0, prism: false };

// Geeft een (hergebruikt) object terug: intensity 0..1, color rgb 0..1, pan/tilt in graden, beam in graden
export function fixtureOutput(obj, timeSec) {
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
    out.pan = moving ? (p.pan ?? obj.homePan ?? 0) : 0;
    out.tilt = moving ? (p.tilt ?? obj.homeTilt ?? 0) : 0;
    const z = p.zoom != null ? p.zoom : 0.5;
    out.beam = type.beam.min + (type.beam.max - type.beam.min) * z;
    // preview-gobo: index in de gobolijst van het type (Programmer)
    out.gobo = p.gobo != null ? (goboChoices(type)[p.gobo] || null) : null;
    out.goboSpin = p.goboSpin || 0;
    out.prism = !!p.prism && type.channels.some((c) => c.attr === 'prism');
    return out;
  }

  const d = uni.data;
  const base = obj.address - 1;
  const chs = type.channels;
  const v = {};
  for (let i = 0; i < chs.length; i++) {
    const a = chs[i].attr;
    if (a === 'gobo' && v.gobo != null && v.gobo2 == null) { v.gobo2 = d[base + i] || 0; continue; }
    if (a === 'none' || v[a] != null) continue;
    v[a] = d[base + i] || 0;
  }
  const n8 = (x) => x / 255;
  const n16 = (hi, lo) => ((hi << 8) | (lo || 0)) / 65535;

  // Intensiteit
  let I = v.intensity != null ? (v.intensityFine != null ? n16(v.intensity, v.intensityFine) : n8(v.intensity)) : 1;
  if (v.shutter != null) I *= shutterState(type, v.shutter, timeSec);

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
  if (v.ctc != null && v.ctc > 0 && (v.red == null)) {
    const warm = cctToRgb(3000); const k = n8(v.ctc);
    c = c.map((x, i) => x * (1 - k + k * warm[i]));
  }

  // Pan/tilt
  if (moving) {
    const pr = obj.panRange || type.pan || 540, tr = obj.tiltRange || type.tilt || 270;
    const p = v.pan != null ? (v.panFine != null ? n16(v.pan, v.panFine) : n8(v.pan)) : 0.5;
    const t = v.tilt != null ? (v.tiltFine != null ? n16(v.tilt, v.tiltFine) : n8(v.tilt)) : 0.5;
    out.pan = (p - 0.5) * pr * (obj.panInvert ? -1 : 1);
    out.tilt = (t - 0.5) * tr * (obj.tiltInvert ? -1 : 1);
  } else { out.pan = 0; out.tilt = 0; }

  // Zoom
  let z = v.zoom != null ? n8(v.zoom) : 0.5;
  if (type.zoomInvert) z = 1 - z;
  out.beam = type.beam.min + (type.beam.max - type.beam.min) * z;

  // Gobo (vaste of roterende gobo-wielkeuze) + rotatiesnelheid + prisma
  out.gobo = null; out.goboSpin = 0; out.prism = false;
  // twee gobowielen (vast + draaiend): het draaiende wiel (2e) gaat voor als dat niet open staat
  if (v.gobo != null) out.gobo = (v.gobo2 != null && type.gobo2 ? wheelGobo(type, v.gobo2, type.gobo2) : null) || wheelGobo(type, v.gobo);
  if (v.goboRot != null && out.gobo) {
    // grof: 0–127 stand (index), 128–255 draaien; richting en snelheid uit de waarde
    out.goboSpin = v.goboRot > 135 ? ((v.goboRot - 135) / 120) * (v.goboRot > 195 ? -3 : 3) : 0;
  }
  if (v.prism != null) out.prism = v.prism > 20;

  out.intensity = Math.max(0, Math.min(1, I));
  out.color = c;
  return out;
}

export function setStatus(s) {
  Object.assign(dmxStatus, s);
  dmxStatus.connected = true;
  emit('dmx-status', dmxStatus);
}
