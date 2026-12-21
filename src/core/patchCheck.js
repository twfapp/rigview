// RigView – Live patch-check. Kijkt naar de DMX die binnenkomt en vergelijkt die met de patch:
// welke lampen krijgen nooit data (verkeerd adres/universe op de Hog of in RigView), en op welke
// kanalen komt data binnen waar geen lamp op gepatcht staat. Werkt het best als je op de Hog alle
// lampen even aanzet (bv. alles op full of een chase door alle lampen).
import { on, fixtures, footprint, getType, emit } from './store.js';
import { universes, isUniverseLive } from './dmx.js';

// ---------- pure analyse (ook gebruikt door de tests) ----------
// fx: [{ id, fid, universe, address, count }]; seen: Map(universe -> Uint8Array(512) hoogste waarde ooit);
// live: Set van universes waarvan data binnenkwam
export function analyzePatch(fx, seen, live) {
  const covered = new Map(); // universe -> Uint8Array(513) gedekt door een lamp
  const rows = [];
  for (const f of fx) {
    if (!f.universe || !f.address) { rows.push({ ...f, status: 'unpatched' }); continue; }
    let cov = covered.get(f.universe);
    if (!cov) { cov = new Uint8Array(513); covered.set(f.universe, cov); }
    const end = Math.min(512, f.address + f.count - 1);
    for (let a = f.address; a <= end; a++) cov[a] = 1;
    if (!live.has(f.universe)) { rows.push({ ...f, status: 'nouni' }); continue; }
    const s = seen.get(f.universe);
    let any = 0, max = 0;
    for (let a = f.address; a <= end; a++) { const v = s ? s[a - 1] : 0; if (v) { any++; if (v > max) max = v; } }
    rows.push({ ...f, status: any ? 'ok' : 'none', active: any, max });
  }
  // data zonder lamp (aaneengesloten stukken)
  const orphans = [];
  for (const [u, s] of seen) {
    const cov = covered.get(u);
    if (!cov) continue; // hele universe zonder lamp: staat al bij strangeUnis
    let start = null;
    for (let a = 1; a <= 513; a++) {
      const hit = a <= 512 && s[a - 1] > 0 && !(cov && cov[a]);
      if (hit && start == null) start = a;
      if (!hit && start != null) { orphans.push({ universe: u, from: start, to: a - 1 }); start = null; }
    }
  }
  orphans.sort((a, b) => a.universe - b.universe || a.from - b.from);
  const patchedUnis = new Set(fx.filter((f) => f.universe).map((f) => f.universe));
  const strangeUnis = [...live].filter((u) => !patchedUnis.has(u)).sort((a, b) => a - b);
  const order = { none: 0, nouni: 1, unpatched: 2, ok: 3 };
  rows.sort((a, b) => order[a.status] - order[b.status] || (a.universe || 0) - (b.universe || 0) || (a.address || 0) - (b.address || 0));
  const count = (st) => rows.filter((r) => r.status === st).length;
  return { rows, orphans, strangeUnis, ok: count('ok'), none: count('none'), nouni: count('nouni'), unpatched: count('unpatched') };
}

// ---------- in de app ----------
export const check = { running: false, since: 0, seen: new Map(), live: new Set() };
let pend = false;

function collect() {
  if (!check.running) return;
  for (const [u, e] of universes) {
    if (!isUniverseLive(u)) continue;
    check.live.add(u);
    let s = check.seen.get(u);
    if (!s) { s = new Uint8Array(512); check.seen.set(u, s); }
    const d = e.data;
    for (let i = 0; i < 512 && i < d.length; i++) if (d[i] > s[i]) s[i] = d[i];
  }
  if (!pend) { pend = true; setTimeout(() => { pend = false; emit('patchcheck'); }, 300); }
}

export function startCheck() {
  check.running = true; check.since = Date.now(); check.seen = new Map(); check.live = new Set();
  emit('patchcheck');
}
export function stopCheck() { check.running = false; emit('patchcheck'); }

export function currentResult() {
  const fx = fixtures().map((f) => ({ id: f.id, fid: f.fid, name: f.name || getType(f.typeId)?.name || '', universe: f.universe, address: f.address, count: footprint(f) }));
  return analyzePatch(fx, check.seen, check.live);
}

export function initPatchCheck() {
  on('dmx-frames', collect);
}
