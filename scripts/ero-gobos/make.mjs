// ERO 150BSW MKII gobo's uit de Bax Music-demovideo: vorm op de vloer -> recht (ellips 3.28:1 -> cirkel),
// open bundel = 337 px breed -> straal 236 in 512. Glad overgetrokken, metaal zwart op transparant.
import fs from 'fs';
import { smoothClosed, rdpClosed, smoothPath } from './trace.mjs';
const [shapesFile, outDir] = process.argv.slice(2);
const S = JSON.parse(fs.readFileSync(shapesFile, 'utf8'));
const K = 3.28, OPEN = 337, R = 236, N = 1024;
function decode(o) { const B = new Uint8Array(o.w * o.h); let p = 0, b = 0; for (const r of o.rle.split(',')) { const n = parseInt(r, 36); if (b) B.fill(1, p, p + n); p += n; b ^= 1; } return B; }
function field(o, { rot = 0, fit = false, minX = 0 } = {}) {
  const B = decode(o), W = o.w, H = o.h;
  // tekst ('…NG)') links weghalen, daarna omhullend kader van de echte vorm
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (o.x + x < minX) B[y * W + x] = 0; if (B[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  const ccx = (x0 + x1 + 1) / 2, ccy = (y0 + y1 + 1) / 2;
  // vullen ze de hele opening (patroon tot aan de rand), dan kader = cirkel; anders vaste maat van de open bundel
  const kk = fit === true ? (x1 - x0 + 1) / (y1 - y0 + 1) : K, sc = fit ? (2 * R * 0.95) / (x1 - x0 + 1) : (2 * R) / OPEN;
  const at = (x, y) => { if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return 0; const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const g = (a, b) => (a < W && b < H ? B[b * W + a] : 0); return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy; };
  const F = new Float32Array(N * N), c = Math.cos(rot), s = Math.sin(rot);
  for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) {
    let u = (X + 0.5) / 2 - 256, v = (Y + 0.5) / 2 - 256; [u, v] = [c * u - s * v, s * u + c * v];
    F[Y * N + X] = at(ccx + u / sc, ccy + v / (sc * kk));
  }
  return blur(blur(F, 5), 3);
}
function blur(F, r) { // box blur (x dan y)
  const T = new Float32Array(N * N), O = new Float32Array(N * N);
  for (let y = 0; y < N; y++) { let a = 0; for (let x = -r; x <= r; x++) a += F[y * N + Math.min(N - 1, Math.max(0, x))]; for (let x = 0; x < N; x++) { T[y * N + x] = a / (2 * r + 1); a += F[y * N + Math.min(N - 1, x + r + 1)] - F[y * N + Math.max(0, x - r)]; } }
  for (let x = 0; x < N; x++) { let a = 0; for (let y = -r; y <= r; y++) a += T[Math.min(N - 1, Math.max(0, y)) * N + x]; for (let y = 0; y < N; y++) { O[y * N + x] = a / (2 * r + 1); a += T[Math.min(N - 1, y + r + 1) * N + x] - T[Math.max(0, y - r) * N + x]; } }
  return O;
}
// marching squares -> gesloten lijnen in 512-coördinaten
function contours(F, t = 0.50137) {
  const key = (p) => p[0].toFixed(3) + ',' + p[1].toFixed(3);
  const v = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : F[y * N + x]);
  const lerp = (a, b, pa, pb) => { const k = (t - a) / (b - a); return [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k]; };
  const edges = [];
  for (let y = -1; y < N; y++) for (let x = -1; x < N; x++) {
    const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
    const idx = (a > t ? 8 : 0) | (b > t ? 4 : 0) | (c > t ? 2 : 0) | (d > t ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const T_ = lerp(a, b, [x, y], [x + 1, y]), Rr = lerp(b, c, [x + 1, y], [x + 1, y + 1]), B_ = lerp(d, c, [x, y + 1], [x + 1, y + 1]), L = lerp(a, d, [x, y], [x, y + 1]);
    const tab = { 1: [[L, B_]], 2: [[B_, Rr]], 3: [[L, Rr]], 4: [[Rr, T_]], 5: [[L, T_], [Rr, B_]], 6: [[B_, T_]], 7: [[L, T_]], 8: [[T_, L]], 9: [[T_, B_]], 10: [[T_, Rr], [B_, L]], 11: [[T_, Rr]], 12: [[Rr, L]], 13: [[Rr, B_]], 14: [[B_, L]] }[idx];
    for (const [p, q] of tab) edges.push([p, q]);
  }
  // ongerichte koppeling: elk punt heeft precies 2 buren
  const nb = new Map(), pt = new Map();
  const add = (k, o) => { if (!nb.has(k)) nb.set(k, []); nb.get(k).push(o); };
  for (const [p, q] of edges) { const kp = key(p), kq = key(q); if (kp === kq) continue; pt.set(kp, p); pt.set(kq, q); add(kp, kq); add(kq, kp); }
  const loops = [], seen = new Set();
  for (const [k0] of nb) { if (seen.has(k0)) continue; const loop = []; let prev = null, k = k0, guard = 0;
    while (k && !seen.has(k) && guard++ < 1e6) { seen.add(k); loop.push(pt.get(k)); const n = nb.get(k); const nx = n.find((m) => m !== prev && !seen.has(m)); prev = k; k = nx; }
    if (loop.length > 12) loops.push(loop.map(([x, y]) => [(x + 0.5) / 2, (y + 0.5) / 2])); }
  return loops;
}
const area = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function svg(F, name) {
  // licht buiten de cirkel weg
  for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) if (Math.hypot((X + 0.5) / 2 - 256, (Y + 0.5) / 2 - 256) > R - 2) F[Y * N + X] = 0;
  let light = 0, inside = 0; for (let Y = 0; Y < N; Y += 2) for (let X = 0; X < N; X += 2) { if (Math.hypot(X / 2 - 256, Y / 2 - 256) > R) continue; inside++; if (F[Y * N + X] > 0.5) light++; }
  const loops = contours(F).filter((P) => Math.abs(area(P)) > 6).map((P) => smoothPath(rdpClosed(smoothClosed(P, 4, 3), 0.35)));
  const circle = `M${256 - R} 256a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
  const body = `<path fill="#000" fill-rule="evenodd" d="${circle}${loops.join('')}"/>`;
  fs.writeFileSync(`${outDir}/${name}.metal.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>\n`);
  console.log(name, 'licht', (light / inside).toFixed(2), 'lijnen', loops.length);
}
// beam reducers: zuivere cirkels, maten gemeten in de video (60/113/163/222 van 337)
function disc(frac) { const F = new Float32Array(N * N); const r = R * frac; for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) { const d = Math.hypot((X + 0.5) / 2 - 256, (Y + 0.5) / 2 - 256); F[Y * N + X] = Math.min(1, Math.max(0, (r - d) * 2 + 0.5)); } return F; }
function bar(frac) { const F = new Float32Array(N * N); const h = R * frac; for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) { const d = Math.abs((Y + 0.5) / 2 - 256); F[Y * N + X] = Math.min(1, Math.max(0, (h - d) * 2 + 0.5)); } return F; }
[60, 113, 163, 222].forEach((w, i) => svg(disc(w / OPEN), `ero-150bsw-vast-${i + 1}`));
svg(field(S['71']), 'ero-150bsw-vast-5');
svg(field(S['72.5']), 'ero-150bsw-vast-6');
svg(bar(0.29), 'ero-150bsw-rot-1');
svg(field(S['49.5'], { fit: true }), 'ero-150bsw-rot-2');
svg(field(S['51'], { fit: true }), 'ero-150bsw-rot-3');
svg(field(S['53'], { fit: true }), 'ero-150bsw-rot-4');
svg(field(S['55'], { minX: 950, fit: 'w' }), 'ero-150bsw-rot-5');
svg(field(S['57'], { minX: 950, fit: 'w' }), 'ero-150bsw-rot-6');
