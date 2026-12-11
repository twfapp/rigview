// Ayra ERO Micro Spot: 7 gobo's als zuivere geometrie (512×512, wit = licht op zwart).
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
const C = 256, R = 236;
const f = (v) => +v.toFixed(2);
const rad = (d) => (d * Math.PI) / 180;
const P = (r, a) => [C + r * Math.cos(a), C + r * Math.sin(a)];
const svg = (body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#000"/>${defs}<clipPath id="c"><circle cx="256" cy="256" r="${R}"/></clipPath><g fill="#fff" clip-path="url(#c)">${body}</g></svg>`;
const circle = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const ellipse = (x, y, rx, ry, deg) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${f(deg)} ${f(x)} ${f(y)})"/>`;
const G = {};

// 1: ronde ring, overal even breed, 3 gelijke sleuven op 120°
{
  const ro = 232, ri = 162, gap = 26; // gap = breedte van de sleuf in px
  let d = '';
  for (let k = 0; k < 3; k++) {
    const mid = rad(-90 + k * 120);
    const ho = Math.asin(gap / 2 / ro), hi = Math.asin(gap / 2 / ri);
    const a0o = mid + ho, a1o = mid + rad(120) - ho, a0i = mid + hi, a1i = mid + rad(120) - hi;
    const [x0, y0] = P(ro, a0o), [x1, y1] = P(ro, a1o), [x2, y2] = P(ri, a1i), [x3, y3] = P(ri, a0i);
    d += `M${f(x0)} ${f(y0)}A${ro} ${ro} 0 0 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${ri} ${ri} 0 0 0 ${f(x3)} ${f(y3)}Z`;
  }
  G[1] = svg(`<path d="${d}"/>`);
}

// 2: golvende strepen, allemaal even breed en op gelijke afstand, schuin
{
  const ang = -35, step = 44, w = 20, A = 10, k = (2 * Math.PI) / 210;
  let s = '';
  for (let i = -5; i <= 5; i++) {
    const y0 = i * step;
    const pts = [];
    for (let x = -260; x <= 260; x += 6) {
      const y = y0 + A * Math.sin(k * x + i * 0.9);
      if (Math.hypot(x, y) < 222) pts.push([x, y]);
    }
    if (pts.length < 2 || Math.hypot(pts[0][0]-pts[pts.length-1][0], pts[0][1]-pts[pts.length-1][1]) < 150) continue;
    const ca = Math.cos(rad(ang)), sa = Math.sin(rad(ang));
    const T = ([x, y]) => [C + x * ca - y * sa, C + x * sa + y * ca];
    s += `<path d="M${pts.map(T).map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}"/>`;
  }
  G[2] = svg(`<g fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${s}</g>`);
}

// 3: spiraal met 8 gelijke, gebogen bladen
{
  const N = 8, r0 = 34, r1 = 222, turn = rad(78);
  const blade = (rot) => {
    const L = [], Rt = [];
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const t = i / n, r = r0 + (r1 - r0) * t;
      const th = rot + turn * Math.pow(t, 1.4);
      // breedte: smal bij het midden, breed naar buiten, rond einde
      const w = 6 + 30 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5) * (t > 0.86 ? Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2)) : 1);
      // richting van de middenlijn → normaal
      const dt = 0.001, t2 = Math.min(1, t + dt), r2 = r0 + (r1 - r0) * t2, th2 = rot + turn * Math.pow(t2, 1.4);
      const [x, y] = P(r, th), [x2, y2] = P(r2, th2);
      let nx = -(y2 - y), ny = x2 - x; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      L.push([x + nx * w / 2, y + ny * w / 2]); Rt.push([x - nx * w / 2, y - ny * w / 2]);
    }
    const pts = L.concat(Rt.reverse());
    return `<path d="M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z"/>`;
  };
  let s = '';
  for (let k = 0; k < N; k++) s += blade(rad(k * 360 / N));
  G[3] = svg(s);
}

// 4: stippen in gelijke ringen (middenstip + 3 ringen), per ring even groot
{
  let s = circle(C, C, 22);
  const rings = [[72, 7, 17], [138, 12, 19], [204, 17, 20]];
  rings.forEach(([r, n, d], j) => { for (let i = 0; i < n; i++) { const a = rad(-90 + (i + (j % 2) * 0.5) * 360 / n); s += circle(...P(r, a), d); } });
  G[4] = svg(s);
}

// 5: blokjespatroon op een vast, symmetrisch raster: kolommen met vierkantjes en kolommen met
//    staande balken om en om (alles even breed, afgeronde hoeken)
{
  const cell = 54, w = 36, rr = 8;
  let s = '';
  const inside = (x, y, ww, hh) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => Math.hypot(x + a * ww / 2 - C, y + b * hh / 2 - C) < 228);
  const add = (x, y, ww, hh) => { if (inside(x, y, ww, hh)) s += `<rect x="${f(x - ww / 2)}" y="${f(y - hh / 2)}" width="${ww}" height="${f(hh)}" rx="${rr}"/>`; };
  for (let ix = -4; ix <= 4; ix++) {
    const x = C + ix * cell;
    if (ix % 2 === 0) for (let iy = -4; iy <= 4; iy++) add(x, C + iy * cell, w, w);
    else for (let m = -2; m <= 2; m++) add(x, C + m * 2 * cell, w, w + cell);
  }
  G[5] = svg(s);
}

// 6: drie gelijke trossen stippen (hexagonaal raster), 120° uit elkaar
{
  const N = 3, dist = 112, cr = 100, sp = 38, dr = 13;
  const dots = [];
  for (let k = 0; k < N; k++) {
    const a = rad(-90 + k * 120), cx = C + dist * Math.cos(a), cy = C + dist * Math.sin(a);
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      const lx = (i + j * 0.5) * sp, ly = j * sp * Math.sqrt(3) / 2;
      if (Math.hypot(lx, ly) > cr) continue;
      // raster meedraaien met de tros, zodat alle drie precies gelijk zijn
      const x = cx + lx * Math.cos(a) - ly * Math.sin(a), y = cy + lx * Math.sin(a) + ly * Math.cos(a);
      if (Math.hypot(x - C, y - C) > 222) continue;
      if (dots.some(([u, v]) => Math.hypot(u - x, v - y) < sp * 0.8)) continue;
      dots.push([x, y]);
    }
  }
  G[6] = svg(dots.map(([x, y]) => circle(x, y, dr)).join(''));
}

// 7: ringen van ovalen, dwars op de straal, per ring gelijk, naar buiten groter
{
  let s = '';
  const rings = [[58, 6, 13, 10], [112, 8, 27, 14], [166, 10, 38, 18], [214, 10, 52, 22]];
  rings.forEach(([r, n, rx, ry], j) => {
    for (let i = 0; i < n; i++) {
      const a = rad(-90 + (i + (j % 2) * 0.5) * 360 / n);
      const [x, y] = P(r, a);
      s += ellipse(x, y, rx, ry, (a * 180) / Math.PI + 90);
    }
  });
  G[7] = svg(s);
}

for (const [n, s] of Object.entries(G)) fs.writeFileSync(path.join(out, `ero-micro-spot-gobo-${n}.svg`), s);
console.log('klaar', Object.keys(G).length);
