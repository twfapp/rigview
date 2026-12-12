// Tijdelijk hulpscript: foto van een geprojecteerde gobo → rechtgetrokken, strakke vormen.
const load = (s) => new Promise((r, e) => { const i = new Image(); i.onload = () => r(i); i.onerror = e; i.src = s; });

export async function analyse(n, { thr = 170, minArea = 250 } = {}) {
  const img = await load(`/_tmpgobo/${n}.jpg`);
  const W = img.width, H = img.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  for (let i = 0, p = 0; p < W * H; p++, i += 4) m[p] = (d[i] + d[i + 1]) / 2 > thr ? 1 : 0;
  const lbl = new Int32Array(W * H), st = new Int32Array(W * H), comps = [];
  let id = 0;
  for (let p = 0; p < W * H; p++) {
    if (!m[p] || lbl[p]) continue;
    id++; let sp = 0; st[sp++] = p; lbl[p] = id;
    let a = 0, sx = 0, sy = 0, minx = W, miny = H, maxx = 0, maxy = 0;
    while (sp) {
      const q = st[--sp]; const x = q % W, y = (q / W) | 0;
      a++; sx += x; sy += y; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const r = Y * W + X; if (m[r] && !lbl[r]) { lbl[r] = id; st[sp++] = r; }
      }
    }
    comps.push({ id, a, cx: sx / a, cy: sy / a, start: p, minx, miny, maxx, maxy });
  }
  let big = comps.filter((k) => k.a >= minArea && k.cy > 500 && k.miny > 450);
  const tot = big.reduce((s, k) => s + k.a, 0);
  const gx = big.reduce((s, k) => s + k.cx * k.a, 0) / tot, gy = big.reduce((s, k) => s + k.cy * k.a, 0) / tot;
  big = big.filter((k) => Math.hypot(k.cx - gx, k.cy - gy) < 650 && k.minx > 0);
  for (const k of big) k.contour = trace(lbl, W, H, k.id, k.start % W, (k.start / W) | 0);
  return { W, H, comps: big };
}

function trace(lbl, W, H, id, sx, sy) {
  const DX = [-1, -1, 0, 1, 1, 1, 0, -1], DY = [0, -1, -1, -1, 0, 1, 1, 1];
  const inC = (x, y) => x >= 0 && y >= 0 && x < W && y < H && lbl[y * W + x] === id;
  const dirOf = (dx, dy) => { for (let k = 0; k < 8; k++) if (DX[k] === dx && DY[k] === dy) return k; return 0; };
  let x = sx, y = sy, b = 0; const pts = [[x, y]];
  let firstMove = null;
  for (let it = 0; it < 400000; it++) {
    let moved = false;
    for (let k = 1; k <= 8; k++) {
      const dd = (b + k) % 8; const nx = x + DX[dd], ny = y + DY[dd];
      if (inC(nx, ny)) {
        const pd = (b + k - 1) % 8; const bx = x + DX[pd], by = y + DY[pd];
        if (firstMove === null) firstMove = dd;
        else if (x === sx && y === sy && dd === firstMove) return pts.slice(0, -1);
        x = nx; y = ny; b = dirOf(bx - x, by - y); pts.push([x, y]); moved = true; break;
      }
    }
    if (!moved) return pts;
  }
  return pts;
}

export function hull(P) {
  const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

export function polyMoments(P) {
  let A = 0, Cx = 0, Cy = 0, Ixx = 0, Iyy = 0, Ixy = 0;
  for (let i = 0; i < P.length; i++) {
    const [xi, yi] = P[i], [xj, yj] = P[(i + 1) % P.length];
    const cr = xi * yj - xj * yi;
    A += cr; Cx += (xi + xj) * cr; Cy += (yi + yj) * cr;
    Iyy += (xi * xi + xi * xj + xj * xj) * cr; Ixx += (yi * yi + yi * yj + yj * yj) * cr;
    Ixy += (xi * yj + 2 * xi * yi + 2 * xj * yj + xj * yi) * cr;
  }
  A /= 2; const cx = Cx / (6 * A), cy = Cy / (6 * A);
  const vx = Iyy / (12 * A) - cx * cx, vy = Ixx / (12 * A) - cy * cy, cv = Ixy / (24 * A) - cx * cy;
  return { A: Math.abs(A), cx, cy, C: [vx, cv, cv, vy] };
}

// C^(-1/2): maakt een ellips weer rond (zonder te draaien)
export function invSqrt([a, b, , d]) {
  const tr = a + d, det = a * d - b * b, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
  let v1 = Math.abs(b) > 1e-9 ? [l1 - d, b] : (a >= d ? [1, 0] : [0, 1]);
  const n = Math.hypot(...v1); v1 = [v1[0] / n, v1[1] / n]; const v2 = [-v1[1], v1[0]];
  const s1 = 1 / Math.sqrt(l1), s2 = 1 / Math.sqrt(l2);
  return [s1 * v1[0] * v1[0] + s2 * v2[0] * v2[0], s1 * v1[0] * v1[1] + s2 * v2[0] * v2[1], s1 * v1[0] * v1[1] + s2 * v2[0] * v2[1], s1 * v1[1] * v1[1] + s2 * v2[1] * v2[1]];
}

// gesloten lijn gladmaken (voortschrijdend gemiddelde over k punten, een paar keer)
export function smoothClosed(P, k = 6, passes = 3) {
  let Q = P;
  for (let p = 0; p < passes; p++) {
    const n = Q.length, R = new Array(n);
    for (let i = 0; i < n; i++) { let sx = 0, sy = 0; for (let j = -k; j <= k; j++) { const q = Q[(i + j + n) % n]; sx += q[0]; sy += q[1]; } R[i] = [sx / (2 * k + 1), sy / (2 * k + 1)]; }
    Q = R;
  }
  return Q;
}

export function rdpClosed(P, eps) {
  if (P.length < 8) return P;
  let far = 0, fd = -1; for (let i = 0; i < P.length; i++) { const dd = (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2; if (dd > fd) { fd = dd; far = i; } }
  const a = rdp(P.slice(0, far + 1), eps), b = rdp(P.slice(far).concat([P[0]]), eps);
  return a.slice(0, -1).concat(b.slice(0, -1));
}
function rdp(P, eps) {
  if (P.length < 3) return P;
  const [x1, y1] = P[0], [x2, y2] = P[P.length - 1];
  const L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
  let idx = 0, dm = 0;
  for (let i = 1; i < P.length - 1; i++) { const dd = Math.abs((y2 - y1) * P[i][0] - (x2 - x1) * P[i][1] + x2 * y1 - y2 * x1) / L; if (dd > dm) { dm = dd; idx = i; } }
  if (dm > eps) return rdp(P.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(P.slice(idx), eps));
  return [P[0], P[P.length - 1]];
}

export function smoothPath(P, t = 1 / 6) {
  const n = P.length; const f = (v) => +v.toFixed(1);
  let s = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t];
    const c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
    s += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return s + 'Z';
}

// Per foto: scheefstand eruit. Hoe ronder de omtrek, hoe beter: de omhullende van het hele patroon
// wordt een cirkel met straal 232 rond (256,256).
export function mapper(r) {
  const all = r.comps.flatMap((k) => k.contour);
  const h = hull(all), mo = polyMoments(h), M = invSqrt(mo.C);
  const T = ([x, y]) => [M[0] * (x - mo.cx) + M[1] * (y - mo.cy), M[2] * (x - mo.cx) + M[3] * (y - mo.cy)];
  let rad = 0; for (const p of h) { const [u, v] = T(p); rad = Math.max(rad, Math.hypot(u, v)); }
  const s = 232 / rad;
  return ([x, y]) => { const [u, v] = T([x, y]); return [256 + u * s, 256 + v * s]; };
}
