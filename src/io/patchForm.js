// RigView – Invul-patchlijst. Een A4 om in de zaal met pen in te vullen en daarna weer in te scannen.
// Per lamp: zet een kruis/vul het rondje bij OK (adres klopt), bij Weg (hangt er niet), of kleur het
// werkelijke adres in met de cijferrondjes (universe tientallen/eenheden, adres honderdtallen/tientallen/
// eenheden). Vier zwarte hoekblokjes en een streepjescode (blad en lijst) maken het blad leesbaar,
// ook als een foto scheef of in perspectief is genomen.
//
// Alles in millimeters binnen het tekenvak (W × H). Dezelfde maten gebruikt de lezer (readSheet).

export const FORM = {
  W: 186, H: 212,
  marker: 6, markers: [[5, 5], [181, 5], [5, 207], [181, 207]],
  bits: 24, bitX: 20, bitPitch: 4.2, bitY: 5, bitSize: 3,
  y0: 22, rowH: 6.4, rows: 28,
  bubbleR: 1.1,
  ok: 68, gone: 73.5,
  groups: [
    { key: 'ut', label: 'U ×10', x: 79, n: 4 },
    { key: 'uu', label: 'Universe ×1', x: 89.5, n: 10 },
    { key: 'ah', label: 'Adres ×100', x: 116.2, n: 6 },
    { key: 'at', label: '×10', x: 132.1, n: 10 },
    { key: 'au', label: '×1', x: 158.8, n: 10 },
  ],
  pitch: 2.7,
};
const rowY = (i) => FORM.y0 + i * FORM.rowH + FORM.rowH / 2;

// ---------- code op het blad: 16 bits lijst-id, 6 bits bladnummer, 2 bits controle ----------
export function encodeCode(jobId, page) {
  const v = ((jobId & 0xffff) << 6) | (page & 63);
  let ones = 0; for (let i = 0; i < 22; i++) if ((v >> i) & 1) ones++;
  const bits = [];
  for (let i = 21; i >= 0; i--) bits.push((v >> i) & 1);
  bits.push((ones >> 1) & 1, ones & 1);
  return bits;
}
export function decodeCode(bits) {
  if (bits.length !== 24) return null;
  let v = 0; for (let i = 0; i < 22; i++) v = (v << 1) | bits[i];
  let ones = 0; for (let i = 0; i < 22; i++) ones += bits[i];
  if ((((ones >> 1) & 1) !== bits[22]) || ((ones & 1) !== bits[23])) return null;
  if (!bits.slice(0, 22).some(Boolean)) return null; // alles wit = geen code
  return { jobId: v >> 6, page: v & 63 };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

// rows: [{ fid, name, where, universe, address }] (max FORM.rows); geeft SVG (mm) terug
export function sheetSvg(rows, { jobId, page, pages }) {
  const F = FORM;
  const p = [];
  F.markers.forEach(([x, y]) => p.push(`<rect x="${x - F.marker / 2}" y="${y - F.marker / 2}" width="${F.marker}" height="${F.marker}" fill="#000"/>`));
  encodeCode(jobId, page).forEach((b, i) => {
    const x = F.bitX + i * F.bitPitch;
    p.push(b ? `<rect x="${x - F.bitSize / 2}" y="${F.bitY - F.bitSize / 2}" width="${F.bitSize}" height="${F.bitSize}" fill="#000"/>` : `<rect x="${x - F.bitSize / 2}" y="${F.bitY - F.bitSize / 2}" width="${F.bitSize}" height="${F.bitSize}" fill="none" stroke="#ccc" stroke-width=".15"/>`);
  });
  p.push(`<text x="${F.bitX + 24 * F.bitPitch + 2}" y="6" class="pf-s">Blad ${page + 1} van ${pages} · niet op de blokjes schrijven</text>`);
  // kop
  const hy = 16.5;
  p.push(`<text x="2" y="${hy}" class="pf-h">Nr</text><text x="11" y="${hy}" class="pf-h">Lamp / positie</text><text x="51" y="${hy}" class="pf-h">Gepland</text>`);
  p.push(`<text x="${F.ok}" y="${hy}" class="pf-h" text-anchor="middle">OK</text><text x="${F.gone}" y="${hy}" class="pf-h" text-anchor="middle">Weg</text>`);
  F.groups.forEach((g) => p.push(`<text x="${(g.x + (g.n - 1) * F.pitch / 2).toFixed(2)}" y="${hy}" class="pf-h" text-anchor="middle">${g.label}</text>`));
  // scheidingslijnen tussen de groepen (universe | adres) over de hele lijst
  const sepX = [F.ok - 3, ...F.groups.map((g) => g.x - F.bubbleR - 0.6)];
  sepX.forEach((x, k) => p.push(`<line x1="${x.toFixed(2)}" y1="${F.y0 - 6}" x2="${x.toFixed(2)}" y2="${F.y0 + F.rows * F.rowH}" stroke="${k === 0 || k === 3 ? '#000' : '#999'}" stroke-width="${k === 0 || k === 3 ? '.3' : '.15'}"/>`));
  p.push(`<line x1="0" y1="${F.y0 - 0.6}" x2="${F.W}" y2="${F.y0 - 0.6}" stroke="#000" stroke-width=".3"/>`);
  for (let i = 0; i < F.rows; i++) {
    const y = rowY(i);
    const r = rows[i];
    if (i) p.push(`<line x1="0" y1="${(F.y0 + i * F.rowH).toFixed(2)}" x2="${F.W}" y2="${(F.y0 + i * F.rowH).toFixed(2)}" stroke="#bbb" stroke-width=".15"/>`);
    if (!r) continue;
    p.push(`<text x="2" y="${y + 1}" class="pf-n">${esc(r.fid ?? '')}</text>`);
    p.push(`<text x="11" y="${y - 0.4}" class="pf-t">${esc(cut(r.name, 30))}</text><text x="11" y="${y + 2.1}" class="pf-s">${esc(cut(r.where || '', 34))}</text>`);
    p.push(`<text x="51" y="${y + 1}" class="pf-n">${r.universe && r.address ? `${r.universe}.${r.address}` : '—'}</text>`);
    p.push(`<circle cx="${F.ok}" cy="${y}" r="${F.bubbleR + 0.25}" class="pf-b"/><circle cx="${F.gone}" cy="${y}" r="${F.bubbleR + 0.25}" class="pf-b"/>`);
    F.groups.forEach((g) => { for (let k = 0; k < g.n; k++) { const x = g.x + k * F.pitch; p.push(`<circle cx="${x.toFixed(2)}" cy="${y}" r="${F.bubbleR}" class="pf-b"/><text x="${x.toFixed(2)}" y="${(y + 0.65).toFixed(2)}" class="pf-d">${k}</text>`); } });
  }
  const css = '.pf-h{font:700 2.3px Helvetica,Arial,sans-serif}.pf-n{font:700 2.8px Helvetica,Arial,sans-serif}.pf-t{font:2.3px Helvetica,Arial,sans-serif}.pf-s{font:1.9px Helvetica,Arial,sans-serif;fill:#555}.pf-b{fill:none;stroke:#999;stroke-width:.18}.pf-d{font:1.6px Helvetica,Arial,sans-serif;fill:#aaa;text-anchor:middle}';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${F.W} ${F.H}" width="${F.W}mm" height="${F.H}mm" style="display:block"><style>${css}</style>${p.join('')}</svg>`;
}

// ---------- lezen ----------
// img: { width, height, data } (RGBA, zoals ImageData)
function grayOf(img) {
  const { width: w, height: h, data } = img;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  return g;
}

function otsu(g) {
  const hist = new Float64Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = g.length - wB; if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; }
  }
  return thr;
}

// donkere, gevulde, vierkante vlekken (kandidaten voor de hoekblokjes)
function blobs(g, w, h, thr) {
  const seen = new Uint8Array(w * h);
  const out = [];
  const stack = new Int32Array(w * h);
  const minSide = Math.max(4, Math.min(w, h) * 0.008);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || g[s] > thr) continue;
    let sp = 0; stack[sp++] = s; seen[s] = 1;
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
    while (sp) {
      const i = stack[--sp];
      const x = i % w, y = (i / w) | 0;
      n++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !seen[i - 1] && g[i - 1] <= thr) { seen[i - 1] = 1; stack[sp++] = i - 1; }
      if (x < w - 1 && !seen[i + 1] && g[i + 1] <= thr) { seen[i + 1] = 1; stack[sp++] = i + 1; }
      if (y > 0 && !seen[i - w] && g[i - w] <= thr) { seen[i - w] = 1; stack[sp++] = i - w; }
      if (y < h - 1 && !seen[i + w] && g[i + w] <= thr) { seen[i + w] = 1; stack[sp++] = i + w; }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < minSide || bh < minSide) continue;
    const asp = bw / bh;
    if (asp < 0.6 || asp > 1.67) continue;
    if (n / (bw * bh) < 0.7) continue;
    out.push({ x: sx / n, y: sy / n, size: Math.sqrt(n) });
  }
  return out;
}

// homografie: 4 punten (mm) → 4 punten (px)
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Gauss
  for (let c = 0; c < 8; c++) {
    let piv = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const hh = b.map((v, i) => v / A[i][i]);
  return (x, y) => { const d = hh[6] * x + hh[7] * y + 1; return [(hh[0] * x + hh[1] * y + hh[2]) / d, (hh[3] * x + hh[4] * y + hh[5]) / d]; };
}

// leest één gescand blad; geeft { jobId, page, rows: [{ ok, gone, universe, address, unclear, empty }] } of null
export function readSheet(img) {
  const { width: w, height: h } = img;
  const g = grayOf(img);
  const thr = Math.min(otsu(g), 140);
  const cand = blobs(g, w, h, thr);
  if (cand.length < 4) return null;
  const big = Math.max(...cand.map((c) => c.size));
  const pool = cand.filter((c) => c.size >= big * 0.55);
  const corners = [[0, 0], [w, 0], [0, h], [w, h]];
  const pick = corners.map(([cx, cy]) => pool.reduce((a, c) => ((c.x - cx) ** 2 + (c.y - cy) ** 2 < (a.x - cx) ** 2 + (a.y - cy) ** 2 ? c : a)));
  if (new Set(pick).size < 4) return null;
  // papierwit: 90e percentiel
  const hist = new Uint32Array(256); for (let i = 0; i < g.length; i += 7) hist[g[i]]++;
  let tot = 0; const all = Math.ceil(g.length / 7); let white = 255;
  for (let v = 0; v < 256; v++) { tot += hist[v]; if (tot >= all * 0.9) { white = Math.max(1, v); break; } }
  const tries = [pick.map((c) => [c.x, c.y]), [pick[3], pick[2], pick[1], pick[0]].map((c) => [c.x, c.y])]; // gewoon / ondersteboven
  for (const dst of tries) {
    const H = homography(FORM.markers, dst);
    const pxPerMm = Math.hypot(dst[1][0] - dst[0][0], dst[1][1] - dst[0][1]) / (FORM.markers[1][0] - FORM.markers[0][0]);
    const dark = (xmm, ymm, rmm) => {
      const [cx, cy] = H(xmm, ymm);
      const r = Math.max(1, rmm * pxPerMm);
      let s = 0, n = 0;
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        s += g[y * w + x]; n++;
      }
      return n ? Math.max(0, 1 - s / n / white) : 0;
    };
    const bits = Array.from({ length: FORM.bits }, (_, i) => (dark(FORM.bitX + i * FORM.bitPitch, FORM.bitY, FORM.bitSize * 0.3) > 0.45 ? 1 : 0));
    const code = decodeCode(bits);
    if (!code) continue;
    const rIn = FORM.bubbleR * 0.7;
    const rows = [];
    for (let i = 0; i < FORM.rows; i++) {
      const y = rowY(i);
      const ok = dark(FORM.ok, y, rIn), gone = dark(FORM.gone, y, rIn);
      const digit = (gr) => {
        const v = Array.from({ length: gr.n }, (_, k) => dark(gr.x + k * FORM.pitch, y, rIn));
        const order = v.map((d, k) => [d, k]).sort((a, b) => b[0] - a[0]);
        const [b1, b2] = [order[0], order[1] || [0, -1]];
        if (b1[0] < 0.3) return { d: null };
        if (b1[0] - b2[0] < 0.15) return { d: null, unclear: true };
        return { d: b1[1] };
      };
      const D = Object.fromEntries(FORM.groups.map((gr) => [gr.key, digit(gr)]));
      const unclear = Object.values(D).some((x) => x.unclear);
      const anyAddr = D.ah.d != null || D.at.d != null || D.au.d != null;
      const anyUni = D.ut.d != null || D.uu.d != null;
      const address = anyAddr ? (D.ah.d || 0) * 100 + (D.at.d || 0) * 10 + (D.au.d || 0) : null;
      const universe = anyUni ? (D.ut.d || 0) * 10 + (D.uu.d || 0) : null;
      rows.push({ ok: ok > 0.3, gone: gone > 0.3, universe, address, unclear, empty: ok <= 0.3 && gone <= 0.3 && !anyAddr && !anyUni && !unclear });
    }
    return { ...code, rows };
  }
  return null;
}
