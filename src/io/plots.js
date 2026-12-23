// RigView – De twee grote tekeningen van het bouwschema (SVG, zwart-wit én kleur leesbaar op A4 staand):
//   lightPlot()  – lichtplot van boven: alleen trussen, toneel en lampen, zo groot mogelijk op het blad
//   stagePlan()  – podiumplan in de stijl van een podiumtekening: alles met naam, geen nummertjes
// Teksten zoeken altijd een vrije plek (placer) en krijgen een hulplijn als ze verder weg staan.
import { propDef } from '../core/props.js';
import { propSymbol } from './propPlan.js';

const n = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tw = (s, fs, bold) => String(s).length * fs * (bold ? 0.6 : 0.53); // geschatte tekstbreedte (mm)
const text = (x, y, s, fs, { a = 'middle', b = false, col = '#000', halo = true } = {}) => `<text x="${n(x)}" y="${n(y)}" text-anchor="${a}" style="font-size:${fs}px;fill:${col};${b ? 'font-weight:700;' : ''}${halo ? 'paint-order:stroke;stroke:#fff;stroke-width:.7px;stroke-linejoin:round' : ''}">${esc(s)}</text>`;

// ---------- vrije plek zoeken ----------
function placer(W, H, L = 0) { // tekst blijft tussen x = L en W, y = 0 en H
  const boxes = [];
  const over = (r) => boxes.reduce((a, q) => a + Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.h, q.y + q.h) - Math.max(r.y, q.y)) * (q.soft ? 0.15 : 1), 0)
    + (r.x < L || r.y < 0 || r.x + r.w > W || r.y + r.h > H ? 1000 : 0);
  return {
    add: (x, y, w, h, soft = false) => boxes.push({ x, y, w, h, soft }),
    free: (r) => over(r) < 0.01,
    // eerste vrije kandidaat, anders die met de minste overlap
    pick(cands) {
      let best = null, bv = Infinity;
      for (const c of cands) { const v = over(c); if (v < 0.01) { best = c; break; } if (v < bv) { bv = v; best = c; } }
      boxes.push(best); return best;
    },
  };
}

// schaal: de grootste ronde schaal waarop het in het vak past
const SCALES = [20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500];
function fit(x0, x1, z0, z1, W, H) {
  const need = Math.max((x1 - x0) / W, (z1 - z0) / H) * 1000;
  const scale = SCALES.find((s) => s >= need) || Math.ceil(need / 100) * 100;
  const k = 1000 / scale, ox = (W - (x1 - x0) * k) / 2;
  return { scale, k, h: (z1 - z0) * k, X: (x) => ox + (x - x0) * k, Y: (z) => (z - z0) * k };
}
const wrapSvg = (W, H, body) => `<svg viewBox="0 0 ${W} ${n(H)}" width="${W}mm" height="${n(H)}mm" class="plot">${body}</svg>`;
const stageRect = (s) => ({ x: (s.position?.[0] || 0) - (s.width || 0) / 2, z: (s.position?.[2] || 0) - (s.depth || 0) / 2, w: s.width || 0, d: s.depth || 0 });
const clip = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- lichtplot ----------
// d = collect() uit printPlan; world(o) = { p, yaw }; typeOf(f) = lamptype; color(typeId) = vaste kleur per lamptype
export function lightPlot(d, W, H, { world, typeOf, color, dims }) {
  const pts = [];
  d.stages.forEach((s) => { const r = stageRect(s); pts.push([r.x, r.z], [r.x + r.w, r.z + r.d]); });
  const ends = (r) => { const h = (r.o.length || 0) / 2, c = Math.cos(r.yaw) * h, s = Math.sin(r.yaw) * h; return [[r.p.x - c, r.p.z + s], [r.p.x + c, r.p.z - s]]; };
  d.rigs.filter((r) => r.fx.length || !d.stages.length).forEach((r) => pts.push(...ends(r)));
  const hung = new Set(d.rigs.flatMap((r) => r.fx.map((f) => f.id)));
  const loose = d.fx.filter((f) => !hung.has(f.id) && typeOf(f)?.kind !== 'house');
  if (!pts.length) loose.forEach((f) => { const { p } = world(f); pts.push([p.x, p.z]); });
  if (!pts.length) d.rigs.forEach((r) => pts.push(...ends(r)));
  if (!pts.length) pts.push([-2, -2], [2, 2]);
  // losse vloerlampen vlak bij de rig tellen mee; zaallicht en tribune niet (die maken de tekening klein)
  const bb = () => [Math.min(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))];
  const [a0, a1, b0, b1] = bb();
  loose.forEach((f) => { const { p } = world(f); if (p.x > a0 - 4 && p.x < a1 + 4 && p.z > b0 - 4 && p.z < b1 + 4) pts.push([p.x, p.z]); });
  const [x0, x1, z0, z1] = bb();
  const PAD = 9; // mm rondom voor adressen en namen
  const F = fit(x0, x1, z0, z1, W - 2 * PAD, H - 2 * PAD - 7);
  const X = (x) => F.X(x) + PAD, Y = (z) => F.Y(z) + PAD, k = F.k, HH = F.h + 2 * PAD + 7;
  const out = [], pl = placer(W, HH - 6);

  // toneel met voorrand
  d.stages.forEach((s) => { const r = stageRect(s); out.push(`<rect x="${n(X(r.x))}" y="${n(Y(r.z))}" width="${n(r.w * k)}" height="${n(r.d * k)}" style="fill:#f4f1ea;stroke:#999;stroke-width:.2"/>`); });
  if (d.stageFront != null) { const r = stageRect(d.stages[0]); out.push(`<line x1="${n(X(r.x))}" x2="${n(X(r.x + r.w))}" y1="${n(Y(d.stageFront))}" y2="${n(Y(d.stageFront))}" style="stroke:#a33;stroke-width:.7"/>`); }

  // muzikanten en grote instrumenten heel licht, als houvast
  d.objs.filter((o) => !o.hidden && (o.type === 'person' || (o.type === 'prop' && propDef(o).w * propDef(o).d > 1))).forEach((o) => {
    const { p, yaw } = world(o), x = X(p.x), y = Y(p.z);
    if (x < 0 || x > W || y < 0 || y > HH) return;
    if (o.type === 'person') out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(clip(0.2 * k, 1.6, 4))}" style="fill:#d5d0c6"/>`);
    else out.push(`<g transform="translate(${n(x)} ${n(y)}) rotate(${n((-yaw * 180) / Math.PI)})" class="ghost">${propSymbol(o.style, propDef(o), k)}</g>`);
  });

  // trussen: met lampen dik, lege trekken dun gestreept
  d.rigs.forEach((r) => {
    const [[ax, az], [bx, bz]] = ends(r), empty = !r.fx.length;
    const w = empty ? 0.3 : r.o.type === 'truss' ? clip(r.size * k, 1.6, 5) : 0.9;
    const c = [X(ax), Y(az), X(bx), Y(bz)].map(n);
    if (Math.max(...c.filter((_, i) => i % 2)) < 0 || Math.min(...c.filter((_, i) => i % 2)) > HH - 7) return;
    if (r.o.type === 'truss' && !empty) out.push(`<path d="M${c[0]} ${c[1]} L${c[2]} ${c[3]}" style="stroke:#222;stroke-width:${n(w)}"/><path d="M${c[0]} ${c[1]} L${c[2]} ${c[3]}" style="stroke:#fff;stroke-width:${n(w - 0.6)}"/>`);
    else out.push(`<path d="M${c[0]} ${c[1]} L${c[2]} ${c[3]}" style="stroke:${empty ? '#aaa' : '#222'};stroke-width:${w}${empty ? ';stroke-dasharray:2 1.4' : ''}"/>`);
  });

  // lampen: gekleurde schijf met nummer. Past het niet op de eigen plek, dan ernaast met een hulplijn.
  const R = clip(0.17 * k, 2.6, 4);
  const marks = [];
  const drawn = new Set();
  const place = (f, ux, uz) => {
    const { p, yaw } = world(f), t = typeOf(f), x = X(p.x), y = Y(p.z);
    if (x < 0 || x > W || y < 0 || y > HH - 6) return;
    drawn.add(f.id);
    const bar = ['led-bar', 'strip'].includes(t?.kind) || t?.shape === 'pixbar';
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const L = bar ? clip((dims(t).w || 1) * k, 2 * R + 2, 40) : 2 * R, T = bar ? R * 1.5 : 2 * R;
    const w = L * c + T * s, h = L * s + T * c;
    const cand = [0, 1, -1, 2, -2, 3, -3].map((i) => { const dx = -uz * i * (h + 0.5), dy = ux * i * (h + 0.5); return { x: x + dx - w / 2, y: y + dy - h / 2, w, h, cx: x + dx, cy: y + dy }; });
    const q = pl.pick(cand);
    marks.push({ f, t, x, y, q, w, h, col: color(f.typeId) });
  };
  d.rigs.forEach((r) => r.fx.forEach((f) => place(f, Math.abs(Math.cos(r.yaw)), Math.abs(Math.sin(r.yaw)))));
  loose.forEach((f) => place(f, 1, 0));
  marks.forEach(({ x, y, q }) => { if (Math.hypot(q.cx - x, q.cy - y) > 0.5) out.push(`<path d="M${n(x)} ${n(y)} L${n(q.cx)} ${n(q.cy)}" style="stroke:#222;stroke-width:.25"/><circle cx="${n(x)}" cy="${n(y)}" r=".6"/>`); });
  marks.forEach(({ f, q, w, h, col }) => {
    const id = String(f.fid ?? ''), fs = n(Math.min(3.4, (Math.max(2 * R, w) * 0.86) / Math.max(1.7, id.length * 0.6)));
    out.push(`<rect x="${n(q.x)}" y="${n(q.y)}" width="${n(w)}" height="${n(h)}" rx="${n(w > 2 * R + 0.1 || h > 2 * R + 0.1 ? 0.7 : R)}" style="fill:${col};stroke:#fff;stroke-width:.35"/>`, text(q.cx, q.cy + fs * 0.35, id, fs, { b: true, col: '#fff', halo: false }));
  });
  d.rigs.filter((r) => r.fx.length).forEach((r) => {
    const c = ends(r).flatMap(([a, b]) => [X(a), Y(b)]), w = r.o.type === 'truss' ? clip(r.size * k, 1.6, 5) : 0.9;
    // truss zelf is 'zachte' ruimte: liever geen tekst eroverheen
    const N = Math.max(1, Math.ceil(Math.hypot(c[2] - c[0], c[3] - c[1]) / 2));
    for (let i = 0; i <= N; i++) pl.add(c[0] + ((c[2] - c[0]) * i) / N - 0.7, c[1] + ((c[3] - c[1]) * i) / N - w / 2, 1.4, w, true);
  });
  // naam bij elke truss met lampen, langs de truss op de eerste vrije plek
  d.rigs.filter((r) => r.fx.length).forEach((r) => {
    const name = (r.o.name || (r.o.type === 'truss' ? 'Truss' : 'Trekstang')).replace(/\s*\(.*\)$/, ''), fs = 2.9, w = tw(name, fs, true), h = fs;
    const [e0, e1] = ends(r).map(([a, b]) => [X(a), Y(b)]);
    const cands = [];
    if (Math.abs(Math.sin(r.yaw)) > 0.7) { // in de diepte: onder of boven het uiteinde
      const lo = e0[1] > e1[1] ? e0 : e1, hi = lo === e0 ? e1 : e0;
      for (const [e, dy] of [[lo, 1], [lo, 4.5], [hi, -h - 1]]) { const x = clip(e[0] - w / 2, 0, W - w); cands.push({ x, y: e[1] + dy, w, h }); }
    } else {
      const a = Math.min(e0[0], e1[0]), b = Math.max(e0[0], e1[0]), y = (e0[1] + e1[1]) / 2, g = r.o.type === 'truss' ? clip(r.size * k, 1.6, 5) / 2 + 0.7 : 1.2;
      for (const oy of [-g - h, g]) for (const x of [a, (a + b - w) / 2, b - w, a + (b - a) * 0.25, a + (b - a) * 0.75 - w]) cands.push({ x: clip(x, 0, W - w), y: y + oy, w, h });
    }
    const c = pl.pick(cands); out.push(text(c.x, c.y + fs * 0.82, name, fs, { a: 'start', b: true }));
  });
  // adressen
  marks.forEach(({ f, q, w, h }) => {
    if (!f.universe || !f.address) return;
    const a = `${f.universe}.${f.address}`, fs = 2.5, tW = tw(a, fs);
    const c = pl.pick([[q.cx - tW / 2, q.y - fs - 0.2], [q.cx - tW / 2, q.y + h + 0.3], [q.x + w + 0.6, q.cy - fs / 2], [q.x - tW - 0.6, q.cy - fs / 2], [q.x + w * 0.8, q.y - fs], [q.x + w * 0.8, q.y + h], [q.x - tW + w * 0.2, q.y - fs], [q.x - tW + w * 0.2, q.y + h]].map(([x, y]) => ({ x, y, w: tW, h: fs })));
    out.push(text(c.x, c.y + fs * 0.82, a, fs, { a: 'start', col: '#222' }));
  });
  if (d.stageFront != null) { const r = stageRect(d.stages[0]), t = 'VOORRAND', fs = 2.3, w = tw(t, fs); const c = pl.pick([[0.02, 0.8], [0.5, 0.8], [0.8, 0.8]].map(([u, dy]) => ({ x: X(r.x + r.w * u), y: Y(d.stageFront) + dy, w, h: fs }))); out.push(text(c.x, c.y + fs * 0.85, t, fs, { a: 'start', col: '#a33' })); }
  out.push(text(W / 2, HH - 0.8, '▼  PUBLIEK  ▼', 3.2, { b: true, col: '#444' }));
  return { svg: wrapSvg(W, HH, out.join('')), scale: F.scale, h: HH, missing: d.fx.filter((f) => !drawn.has(f.id)) };
}

// ---------- podiumplan ----------
// kleine blokken op het podium (bv. een pedalboard) doen mee als gewone spullen
export const defOf = (o) => (o.type === 'box' ? { name: o.name || 'Blok', w: o.width || 0.4, d: o.depth || 0.3 } : propDef(o));
const WHO = ['#b3432b', '#2d6e8e', '#4d7d36', '#7a4a9c', '#b07a12', '#a8326f'];
const firstName = (o) => String(o.name || '').replace(/\s*\(.*\)$/, '').trim() || 'Persoon';
const roleOf = (o) => (/\(([^)]*)\)/.exec(o.name || '') || [])[1] || '';
const LEGEND = { mic: 'microfoon', wedge: 'monitor (wedge)', guitar: 'gitaar op standaard', di: 'DI-box', amp: 'gitaarversterker', power: 'stroompunt 230V' };
const kindOf = (o) => (o.type === 'box' ? 'box' : o.style === 'boom' ? 'mic' : String(o.style || '').startsWith('guitar') ? 'guitar' : o.style);

function symbol(kind, x, y, k, o, yaw = 0) {
  const rot = `transform="translate(${n(x)} ${n(y)}) rotate(${n((-yaw * 180) / Math.PI)})"`;
  switch (kind) {
    case 'mic': return `<circle cx="${n(x)}" cy="${n(y)}" r="1.7" style="fill:#c8412b;stroke:#000;stroke-width:.35"/>`;
    case 'power': return `<rect x="${n(x - 1.8)}" y="${n(y - 1.8)}" width="3.6" height="3.6" style="fill:#f2c230;stroke:#000;stroke-width:.3"/>`;
    case 'di': return `<rect x="${n(x - 3.2)}" y="${n(y - 2)}" width="6.4" height="4" style="fill:#fff;stroke:#000;stroke-width:.35"/>${text(x, y + 1, 'DI', 2.8, { b: true, halo: false })}`;
    case 'guitar': return `<path d="M${n(x)} ${n(y - 3.8)} L${n(x + 2.4)} ${n(y + 3)} L${n(x - 2.4)} ${n(y + 3)} Z" style="fill:#fff;stroke:#000;stroke-width:.4"/>`;
    case 'wedge': { const s = clip(k / 25, 0.65, 1.1); return `<path ${rot} d="M${n(-4.6 * s)} ${n(-3 * s)} L${n(4.6 * s)} ${n(-3 * s)} L${n(6.4 * s)} ${n(3 * s)} L${n(-6.4 * s)} ${n(3 * s)} Z" style="fill:#3b4754;stroke:#000;stroke-width:.3"/>`; }
    case 'amp': { const w = Math.max(9, 0.62 * k), h = Math.max(4.4, 0.27 * k); return `<g ${rot}><rect x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" style="fill:#2a3038;stroke:#000;stroke-width:.3"/></g>${text(x, y + 0.9, 'AMP', 2.6, { b: true, col: '#fff', halo: false })}`; }
    case 'box': { const q = defOf(o); return `<rect ${rot} x="${n((-q.w * k) / 2)}" y="${n((-q.d * k) / 2)}" width="${n(q.w * k)}" height="${n(q.d * k)}" rx=".4" style="fill:#7a7f86;stroke:#000;stroke-width:.3"/>`; }
    default: return `<g ${rot} class="${kind === 'grand' || kind === 'upright' ? 'dark' : ''}">${propSymbol(o.style, defOf(o), k)}</g>`;
  }
}
const SIZE = { mic: [3.6, 3.6], power: [3.8, 3.8], di: [6.6, 4.2], guitar: [5, 7], wedge: [13, 6.4] };

// naam zonder wie het is, volgnummer en overbodige woorden: 'DI Marco 2 (bas)' → 'DI (bas)'
function label(o, people) {
  let s = String(o.name || defOf(o).name);
  people.forEach((p) => { s = s.replace(new RegExp(`(^|\\s)${firstName(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$|\\))`, 'gi'), ' '); });
  return s.replace(/\s+op (standaard|statief|hengelstatief)/i, '').replace(/\s+\d+(?=\s|$)/, ' ').replace(/\s+/g, ' ').trim();
}
function lines(s, max) {
  const out = [];
  s.split(' ').forEach((w) => { const l = out[out.length - 1]; if (l != null && `${l} ${w}`.length <= max) out[out.length - 1] = `${l} ${w}`; else out.push(w); });
  return out;
}

export function stagePlan(d, items, W, H, { world }) {
  const pts = [];
  d.stages.forEach((s) => { const r = stageRect(s); pts.push([r.x, r.z], [r.x + r.w, r.z + r.d]); });
  if (!pts.length) items.forEach((o) => { const { p } = world(o); pts.push([p.x - 1.2, p.z - 1.2], [p.x + 1.2, p.z + 1.2]); });
  const x0 = Math.min(...pts.map((q) => q[0])), x1 = Math.max(...pts.map((q) => q[0])), z0 = Math.min(...pts.map((q) => q[1])), z1 = Math.max(...pts.map((q) => q[1]));
  const TOP = 5.5, BOT = 7;
  const F = fit(x0, x1, z0, z1, W - 12, H - TOP - BOT);
  const X = (x) => F.X(x) + 6, Y = (z) => F.Y(z) + TOP, k = F.k, HH = F.h + TOP + BOT;
  const out = [text(W / 2, 3.4, 'ACHTERKANT PODIUM', 3, { b: true, col: '#555' })];
  if (d.stages.length) d.stages.forEach((s) => { const r = stageRect(s); out.push(`<rect x="${n(X(r.x))}" y="${n(Y(r.z))}" width="${n(r.w * k)}" height="${n(r.d * k)}" style="fill:#f4efe7;stroke:#1b2430;stroke-width:.6"/>`); });
  if (d.stageFront != null) { const r = stageRect(d.stages[0]); out.push(`<line x1="${n(X(r.x))}" x2="${n(X(r.x + r.w))}" y1="${n(Y(d.stageFront))}" y2="${n(Y(d.stageFront))}" style="stroke:#b3432b;stroke-width:1.2"/>`); }
  const side = (x, r, t) => `<g transform="translate(${n(x)} ${n(Y((z0 + z1) / 2))}) rotate(${r})">${text(0, 0, t, 2.6, { b: true, col: '#777' })}</g>`;
  if (d.stages.length) out.push(side(X(x0) - 2, -90, 'LINKS (vanuit de zaal)'), side(X(x1) + 2, 90, 'RECHTS (vanuit de zaal)'));
  out.push(text(W / 2, HH - 1.2, '▼  PUBLIEK  ▼', 3.4, { b: true, col: '#444' }));

  const inside = items.filter((o) => { const { p } = world(o); return p.x > x0 - 0.3 && p.x < x1 + 0.3 && p.z > z0 - 0.3 && p.z < z1 + 0.3; });
  const people = inside.filter((o) => o.type === 'person'), props = inside.filter((o) => o.type !== 'person');
  const big = (o) => defOf(o).w * defOf(o).d > 0.8;
  const pl = placer(X(x1) - 0.5, HH - BOT - 0.8, X(x0) + 0.5);
  const at = (o) => { const { p, yaw } = world(o); let z = p.z, x = p.x; if (o.style === 'boom') { x -= 0.2 * Math.sin(yaw); z -= 0.2 * Math.cos(yaw); } return { x: X(x), y: Y(z), yaw, wx: p.x, wz: p.z }; };
  const box = (o) => { const pd = defOf(o), s = SIZE[kindOf(o)], a = world(o).yaw, c = Math.abs(Math.cos(a)), q = Math.abs(Math.sin(a)); const w = s ? s[0] : Math.max(kindOf(o) === 'amp' ? 9 : 0, pd.w * k), h = s ? s[1] : Math.max(kindOf(o) === 'amp' ? 4.4 : 0, pd.d * k); return [w * c + h * q, w * q + h * c]; };
  const R = clip(0.2 * k, 3.4, 5.2);
  // grote instrumenten eerst, dan de rest eroverheen
  props.sort((a, b) => big(b) - big(a)).forEach((o) => { const q = at(o), [w, h] = box(o); out.push(symbol(kindOf(o), q.x, q.y, k, o, q.yaw)); pl.add(q.x - w / 2, q.y - h / 2, w, h); });
  people.forEach((o, i) => { const q = at(o); out.push(`<circle cx="${n(q.x)}" cy="${n(q.y)}" r="${n(R)}" style="fill:${WHO[i % WHO.length]};stroke:#1b2430;stroke-width:.5"/>`, text(q.x, q.y + R * 0.36, firstName(o)[0].toUpperCase(), n(R * 1.05), { b: true, col: '#fff', halo: false })); pl.add(q.x - R, q.y - R, 2 * R, 2 * R); });
  // tekst in het instrument zelf
  props.filter(big).forEach((o) => {
    const q = at(o), dark = ['grand', 'upright'].includes(o.style), m = /^(.*?)\s*(?:\((.*)\))?$/.exec(label(o, people)), cx = q.x - (o.style === 'grand' ? 0.25 * k * Math.cos(q.yaw) : 0), cy = q.y - (o.style === 'grand' ? 0.25 * k * Math.cos(q.yaw) : 0);
    out.push(text(cx, cy, m[1].toUpperCase(), 3.4, { b: true, col: dark ? '#fff' : '#000', halo: !dark }));
    if (m[2]) lines(m[2], 20).forEach((l, i) => out.push(text(cx, cy + 3.4 + i * 3, l, 2.5, { col: dark ? '#ddd' : '#333', halo: !dark })));
  });
  // namen van de muzikanten
  const around = (q, w, h, tW, tH, gap = 0.8) => {
    const c = [];
    for (const g of [gap, gap + 3.5, gap + 7, gap + 11]) c.push([q.x - tW / 2, q.y - h / 2 - g - tH], [q.x - tW / 2, q.y + h / 2 + g], [q.x + w / 2 + g, q.y - tH / 2], [q.x - w / 2 - g - tW, q.y - tH / 2], [q.x + w / 2 + g, q.y - h / 2 - g - tH], [q.x - w / 2 - g - tW, q.y - h / 2 - g - tH], [q.x + w / 2 + g, q.y + h / 2 + g], [q.x - w / 2 - g - tW, q.y + h / 2 + g]);
    return c.map(([x, y]) => ({ x, y, w: tW, h: tH }));
  };
  const lead = (q, c) => { const px = clip(q.x, c.x, c.x + c.w), py = clip(q.y, c.y, c.y + c.h); return `<path d="M${n(q.x)} ${n(q.y)} L${n(px)} ${n(py)}" style="stroke:#666;stroke-width:.2"/>`; };
  const labels = [];
  people.forEach((o, i) => {
    const q = at(o), nm = firstName(o).toUpperCase(), ro = lines(roleOf(o), 22), tW = Math.max(tw(nm, 4.2, true), ...ro.map((l) => tw(l, 2.8))), tH = 4.2 + ro.filter(Boolean).length * 3.1;
    const ar = around(q, 2 * R, 2 * R, tW, tH, 1.6), c = pl.pick([ar[2], ar[3], ar[0], ar[1], ...ar.slice(4)]); // liefst rechts of links
    if (Math.hypot(c.x + c.w / 2 - q.x, c.y + c.h / 2 - q.y) > R + tH + tW / 2) labels.push(lead(q, c));
    const cx = c.x + c.w / 2;
    labels.push(text(cx, c.y + 3.5, nm, 4.2, { b: true, col: WHO[i % WHO.length] }));
    ro.filter(Boolean).forEach((l, j) => labels.push(text(cx, c.y + 6.6 + j * 3.1, l, 2.8, { col: '#222' })));
  });
  // namen bij spullen; DI, versterker en 230V zijn aan het teken te herkennen (legenda), behalve als er iets bijzonders bij staat
  props.filter((o) => !big(o) && o.style !== 'bench').forEach((o) => {
    const kd = kindOf(o); let s = label(o, people);
    if (['power', 'amp', 'di'].includes(kd)) { const m = /\(([^)]*)\)/.exec(s); if (!m) return; s = m[1]; }
    const ls = lines(s, 15), fs = 2.6, q = at(o), [w, h] = box(o), tW = Math.max(...ls.map((l) => tw(l, fs))), tH = ls.length * 2.9;
    const below = around(q, w, h, tW, tH, 0.5); [below[0], below[1]] = [below[1], below[0]];
    const c = pl.pick(below), far = Math.hypot(clip(q.x, c.x, c.x + c.w) - q.x, clip(q.y, c.y, c.y + c.h) - q.y) > Math.max(w, h) / 2 + 2.5;
    if (far) labels.push(lead(q, c));
    ls.forEach((l, j) => labels.push(text(c.x + c.w / 2, c.y + 2.2 + j * 2.9, l, fs, { col: '#222' })));
  });
  out.push(...labels);
  const used = Object.keys(LEGEND).filter((kd) => props.some((o) => kindOf(o) === kd));
  const legend = used.length ? `<div class="plegend">${used.map((kd) => { const [w, h] = SIZE[kd] || [9.4, 5]; return `<span><svg viewBox="${-w / 2 - 0.5} ${-h / 2 - 0.5} ${w + 1} ${h + 1}" width="${w + 1}mm" height="${h + 1}mm">${symbol(kd, 0, 0, 14, {})}</svg>${LEGEND[kd]}</span>`; }).join('')}</div>` : '';
  return { svg: wrapSvg(W, HH, out.join('')) + legend, scale: F.scale, h: HH + (used.length ? 10 : 0) };
}
