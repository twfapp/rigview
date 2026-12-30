// RigView – Motoren van moving heads: pan/tilt draaien met een echte snelheid naar hun doel
// (optrekken, op snelheid, afremmen) in plaats van te springen. Pure rekenlogica, geen 3D.
import { state, getType, on } from './store.js';

// Standaard als het type niets weet: hele slag pan 540° in 2,5 s, tilt 270° in 1,5 s (schatting voor een gewone spot).
export const DEFAULT_TIME = { pan: 2.5, tilt: 1.5 };
const DEFAULT_RANGE = { pan: 540, tilt: 270 };
const RAMP = 0.25; // seconden om op volle snelheid te komen

// snelheid (°/s) en versnelling (°/s²) uit bereik en tijd voor de hele slag; tijd = bereik/v + RAMP
export function motorSpec(range, time, factor = 1) {
  const v = (range / Math.max(0.1, time - RAMP)) * factor;
  return { v, a: (v / RAMP) * factor };
}

// Eén as een stap verder. ax = { p: stand (°), v: snelheid (°/s) }. Schiet nooit door en is ook goed bij lage fps.
export function stepAxis(ax, target, dt, spec) {
  const n = Math.max(1, Math.ceil(dt / 0.005)), h = dt / n;
  for (let i = 0; i < n; i++) {
    const e = target - ax.p;
    if (Math.abs(e) < 0.01 && Math.abs(ax.v) < spec.a * h * 2) { ax.p = target; ax.v = 0; return ax; }
    // hoogste snelheid waarmee hij nog op tijd kan stoppen
    const want = Math.sign(e) * Math.min(spec.v, Math.sqrt(2 * spec.a * 0.9 * Math.abs(e)));
    const dv = spec.a * h;
    ax.v += Math.max(-dv, Math.min(dv, want - ax.v));
    const step = ax.v * h;
    if (Math.sign(step) === Math.sign(e) && Math.abs(step) >= Math.abs(e)) { ax.p = target; ax.v = 0; } else ax.p += step;
  }
  return ax;
}

const motors = new Map(); // fixture-id -> { pan, tilt }
on('doc', (e) => { if (e?.reason === 'load') motors.clear(); });

// Waar staat de kop nu? Doel = pan/tilt uit de DMX of preview; start = stand bij het aanzetten (startpositie).
export function moveHead(obj, pan, tilt, dt, start) {
  const s = state.doc.settings;
  let m = motors.get(obj.id);
  if (!m) { m = { pan: { p: start.pan, v: 0 }, tilt: { p: start.tilt, v: 0 } }; motors.set(obj.id, m); }
  if (s.motorFlow === false || s.viewMode === 'build') { // meteen op de plek
    m.pan.p = pan; m.tilt.p = tilt; m.pan.v = m.tilt.v = 0;
    return m;
  }
  const t = getType(obj.typeId), k = s.motorSpeed || 1;
  stepAxis(m.pan, pan, dt, motorSpec(t.pan || DEFAULT_RANGE.pan, t.panTime || DEFAULT_TIME.pan, k));
  stepAxis(m.tilt, tilt, dt, motorSpec(t.tilt || DEFAULT_RANGE.tilt, t.tiltTime || DEFAULT_TIME.tilt, k));
  return m;
}
export const headAt = (id) => { const m = motors.get(id); return m ? { pan: m.pan.p, tilt: m.tilt.p } : null; };
