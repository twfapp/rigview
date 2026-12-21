// RigView – DMX opnemen en terugspelen. Neemt alles op wat er binnenkomt (Art-Net / sACN / testpatroon)
// en speelt het later af zonder console: handig om een show aan een klant of regisseur te laten zien,
// of om cues thuis na te lopen. Alleen gewijzigde frames worden bewaard (per universe).
// Bestand (.rvdmx): gzip van [ 'RVDMX1' | u32 lengte | JSON-kop | frames ], frame = u32 ms · u16 universe · 512 bytes.
import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import { tap, ingestFrames } from './dmx.js';
import { emit } from './store.js';

const MAGIC = 'RVDMX1';
const FRAME = 4 + 2 + 512;

// ---------- pure opslag (ook gebruikt door de tests) ----------
// rec = { name, created, duration (ms), tracks: Map(universe -> [{ t, data }]) }
export function emptyRecording(name = 'Opname') {
  return { name, created: new Date().toISOString(), duration: 0, tracks: new Map() };
}

// frame toevoegen als het anders is dan het vorige frame van die universe
export function addFrame(rec, universe, tMs, data) {
  let tr = rec.tracks.get(universe);
  if (!tr) { tr = []; rec.tracks.set(universe, tr); }
  const last = tr[tr.length - 1];
  if (last && sameData(last.data, data)) { rec.duration = Math.max(rec.duration, tMs); return false; }
  const copy = new Uint8Array(512);
  copy.set(data.subarray ? data.subarray(0, 512) : data.slice(0, 512));
  tr.push({ t: Math.round(tMs), data: copy });
  rec.duration = Math.max(rec.duration, tMs);
  return true;
}

function sameData(a, b) {
  const n = Math.min(512, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  for (let i = n; i < 512; i++) if (a[i] !== 0) return false;
  return true;
}

export function frameCount(rec) { let n = 0; rec.tracks.forEach((t) => (n += t.length)); return n; }

// laatste frame op of vóór tijd t (binair zoeken); -1 = nog niets
export function indexAt(track, t) {
  let lo = 0, hi = track.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (track[mid].t <= t) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return best;
}

export function encodeRecording(rec) {
  const head = strToU8(JSON.stringify({ name: rec.name, created: rec.created, duration: Math.round(rec.duration), universes: [...rec.tracks.keys()] }));
  const n = frameCount(rec);
  const buf = new Uint8Array(MAGIC.length + 4 + head.length + n * FRAME);
  const dv = new DataView(buf.buffer);
  buf.set(strToU8(MAGIC), 0);
  dv.setUint32(MAGIC.length, head.length, true);
  buf.set(head, MAGIC.length + 4);
  let p = MAGIC.length + 4 + head.length;
  // op tijd gesorteerd, zodat het bestand ook als stroom te lezen is
  const all = [];
  rec.tracks.forEach((tr, u) => tr.forEach((f) => all.push([f.t, u, f.data])));
  all.sort((a, b) => a[0] - b[0]);
  for (const [t, u, data] of all) {
    dv.setUint32(p, t, true); dv.setUint16(p + 4, u, true); buf.set(data, p + 6); p += FRAME;
  }
  return gzipSync(buf, { level: 6 });
}

export function decodeRecording(bytes) {
  const buf = gunzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (strFromU8(buf.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('geen RigView-DMX-opname');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const hl = dv.getUint32(MAGIC.length, true);
  const head = JSON.parse(strFromU8(buf.subarray(MAGIC.length + 4, MAGIC.length + 4 + hl)));
  const rec = emptyRecording(head.name);
  rec.created = head.created;
  rec.duration = head.duration || 0;
  for (let p = MAGIC.length + 4 + hl; p + FRAME <= buf.length; p += FRAME) {
    const t = dv.getUint32(p, true), u = dv.getUint16(p + 4, true);
    let tr = rec.tracks.get(u);
    if (!tr) { tr = []; rec.tracks.set(u, tr); }
    tr.push({ t, data: buf.slice(p + 6, p + 6 + 512) });
  }
  return rec;
}

// ---------- opnemen / afspelen in de app ----------
export const recorder = {
  rec: null,          // huidige opname
  mode: 'idle',       // idle | recording | playing | paused
  pos: 0,             // afspeelpositie in ms
  loop: true,
  speed: 1,
};
let t0 = 0, timer = null;
const changed = () => emit('recorder', recorder);

export function startRecording() {
  stopPlayback();
  recorder.rec = emptyRecording(`Opname ${new Date().toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
  recorder.mode = 'recording';
  t0 = performance.now();
  tap.record = (u, data) => addFrame(recorder.rec, u, performance.now() - t0, data);
  timer = setInterval(() => { recorder.rec.duration = performance.now() - t0; changed(); }, 250);
  changed();
}

export function stopRecording() {
  if (recorder.mode !== 'recording') return;
  tap.record = null;
  clearInterval(timer); timer = null;
  recorder.rec.duration = performance.now() - t0;
  recorder.mode = 'idle';
  recorder.pos = 0;
  changed();
}

// stuurt per universe het frame op deze positie; ook ongewijzigde frames opnieuw,
// anders valt de universe na 3 s 'stil' en gaan de lampen uit
function applyAt(pos) {
  const frames = [];
  recorder.rec.tracks.forEach((tr, u) => {
    const i = indexAt(tr, pos);
    if (i >= 0) frames.push({ proto: 'rec', universe: u, data: tr[i].data, from: 'opname' });
  });
  if (frames.length) ingestFrames(frames, { playback: true });
}

export function play() {
  if (!recorder.rec || !frameCount(recorder.rec)) return;
  if (recorder.mode === 'recording') stopRecording();
  if (recorder.pos >= recorder.rec.duration) recorder.pos = 0;
  recorder.mode = 'playing';
  tap.block = true;
  let last = performance.now();
  clearInterval(timer);
  timer = setInterval(() => {
    const now = performance.now();
    recorder.pos += (now - last) * recorder.speed; last = now;
    if (recorder.pos > recorder.rec.duration) {
      if (recorder.loop) recorder.pos = 0; else { recorder.pos = recorder.rec.duration; applyAt(recorder.pos); pause(); return; }
    }
    applyAt(recorder.pos);
    changed();
  }, 1000 / 40);
  changed();
}

export function pause() {
  if (recorder.mode !== 'playing') return;
  clearInterval(timer);
  timer = setInterval(() => applyAt(recorder.pos), 1000); // stilstaand beeld blijft 'live'
  recorder.mode = 'paused';
  changed();
}

export function stopPlayback() {
  if (recorder.mode === 'playing' || recorder.mode === 'paused') {
    clearInterval(timer); timer = null;
    recorder.mode = 'idle';
  }
  tap.block = false;
  changed();
}

export function seek(ms) {
  if (!recorder.rec) return;
  recorder.pos = Math.max(0, Math.min(recorder.rec.duration, ms));
  if (recorder.mode === 'recording') return changed();
  if (recorder.mode === 'idle' && frameCount(recorder.rec)) { tap.block = true; recorder.mode = 'playing'; pause(); }
  applyAt(recorder.pos);
  changed();
}

export function setRecording(rec) {
  stopPlayback();
  recorder.rec = rec; recorder.pos = 0; recorder.mode = 'idle';
  changed();
}
