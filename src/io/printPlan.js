// RigView – Bouwschema als PDF (altijd A4, wit, om te printen).
// Elk blad heeft een kader en een titelblok (productie, zaal, blad, schaal, datum, revisies, bladnummer),
// zoals een gewone lichtplot. Altijd A4 staand. Bladen: voorblad · plot · vooraanzichten (alle trekken onder elkaar)
// · maten · fixturelijst per trek · patch. Lange tabellen lopen door op een volgend blad. Lamptypes van dezelfde soort
// krijgen een letter (CODE). De tekeningen zijn SVG; in de Mac-app maakt Electron er een PDF van,
// in de browser gaat het via het printvenster.
import * as THREE from 'three';
import { state, fixtures, getType, children, footprint } from '../core/store.js';
import { KINDS } from '../core/library.js';
import { ctx } from '../app/context.js';
import { propDef } from '../core/props.js';
import { propSymbol, personSymbol } from './propPlan.js';
import { sheetSvg } from './patchForm.js';
import { compare, objectsOf } from '../ui/tourPanel.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mm = (v) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2).replace('.', ','));
const model = (t) => String(t?.name || '').split(' · ')[0];
const modeOf = (t) => String(t?.name || '').split(' · ')[1] || t?.catalog?.mode || `${t?.channels?.length || 0} kan.`;
const fullName = (t) => (t?.manufacturer && t.manufacturer !== 'Generiek' ? `${t.manufacturer} ${model(t)}` : model(t));

function world(o) {
  const v = ctx.viewport?.views?.get(o.id);
  const p = new THREE.Vector3(...(o.position || [0, 0, 0]));
  let yaw = ((o.rotation?.[1] || 0) * Math.PI) / 180;
  if (v?.root) {
    v.root.updateWorldMatrix(true, false);
    v.root.getWorldPosition(p);
    const q = new THREE.Quaternion(); v.root.getWorldQuaternion(q);
    const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    yaw = Math.atan2(-dir.z, dir.x);
  }
  return { p, yaw };
}

// ---------- lamptekeningen (plotstijl, op schaal) ----------
// Geen foto van de lamp zelf, maar de vaste tekenstijl per soort (spot, wash, beam, profiel, PAR …),
// op de echte afmetingen uit het profiel. Bovenaanzicht: voorkant (lens) wijst naar lokale -y.
const DEF_DIMS = {
  'moving-spot': [0.40, 0.32, 0.65], 'moving-wash': [0.38, 0.30, 0.55], 'moving-beam': [0.32, 0.26, 0.50],
  profile: [0.26, 0.62, 0.45], fresnel: [0.30, 0.36, 0.40], par: [0.26, 0.36, 0.30], 'led-par': [0.26, 0.22, 0.30],
  'led-bar': [1.00, 0.12, 0.16], blinder: [0.42, 0.20, 0.30], strobe: [0.50, 0.20, 0.20], house: [0.22, 0.22, 0.20], flood: [0.36, 0.20, 0.30],
};
function dims(t) {
  const [w, d, h] = DEF_DIMS[t?.kind] || [0.3, 0.3, 0.3];
  const p = t?.physical || {};
  const m = (v, def) => (v > 20 ? v / 1000 : v > 0 ? v : def); // mm of m
  return { w: m(p.width, w), d: m(p.depth, d), h: m(p.height, h) };
}
const R = (x, y, w, h, r = 0, cls = 'sy') => `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}"${r ? ` rx="${f2(r)}"` : ''} class="${cls}"/>`;
const C = (x, y, r, cls = 'sy') => `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r)}" class="${cls}"/>`;
const Ln = (x1, y1, x2, y2, cls = 'sy') => `<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" class="${cls}"/>`;
const cells = (x0, x1, y, s, n) => Array.from({ length: n }, (_, i) => R(x0 + ((i + 0.5) * (x1 - x0)) / n - s / 2, y - s / 2, s, s, s * 0.2)).join('');

// bovenaanzicht in lokale coördinaten rond (0,0), W × D in mm op papier
function topShape(kind, W, D) {
  switch (kind) {
    case 'moving-spot': case 'moving-wash': case 'moving-beam': {
      let s = R(-W / 2, -D * 0.12, W, D * 0.62, W * 0.08) // voet
        + R(-W * 0.47, -D * 0.46, W * 0.11, D * 0.5, W * 0.03) + R(W * 0.36, -D * 0.46, W * 0.11, D * 0.5, W * 0.03); // beugel
      if (kind === 'moving-spot') s += R(-W * 0.31, -D * 0.5, W * 0.62, D * 0.56, W * 0.1) + Ln(-W * 0.31, -D * 0.38, W * 0.31, -D * 0.38) + C(0, -D * 0.2, W * 0.15);
      else if (kind === 'moving-wash') s += R(-W * 0.33, -D * 0.46, W * 0.66, D * 0.52, W * 0.22) + C(0, -D * 0.2, W * 0.26) + C(0, -D * 0.2, W * 0.15);
      else s += R(-W * 0.25, -D * 0.5, W * 0.5, D * 0.54, W * 0.08) + C(0, -D * 0.24, W * 0.12) + C(0, -D * 0.24, W * 0.045, 'syf');
      return s;
    }
    case 'profile': return R(-W * 0.2, D * 0.3, W * 0.4, D * 0.2, W * 0.1) + R(-W * 0.4, -D * 0.06, W * 0.8, D * 0.38, W * 0.18)
      + R(-W * 0.27, -D * 0.5, W * 0.54, D * 0.45, W * 0.04) + Ln(-W * 0.27, -D * 0.42, W * 0.27, -D * 0.42) + Ln(-W * 0.4, D * 0.02, W * 0.4, D * 0.02)
      + R(-W * 0.5, D * 0.04, W * 0.08, D * 0.18) + R(W * 0.42, D * 0.04, W * 0.08, D * 0.18);
    case 'fresnel': return R(-W * 0.4, -D * 0.22, W * 0.8, D * 0.7, W * 0.12) + Ln(-W * 0.4, -D * 0.22, -W * 0.58, -D * 0.5) + Ln(W * 0.4, -D * 0.22, W * 0.58, -D * 0.5)
      + R(-W * 0.4, -D * 0.28, W * 0.8, D * 0.05) + R(-W * 0.5, 0, W * 0.08, D * 0.2) + R(W * 0.42, 0, W * 0.08, D * 0.2);
    case 'par': return R(-W * 0.38, -D * 0.38, W * 0.76, D * 0.88, W * 0.06) + R(-W * 0.46, -D * 0.5, W * 0.92, D * 0.12, W * 0.03) + R(-W * 0.5, -D * 0.05, W * 0.08, D * 0.2) + R(W * 0.42, -D * 0.05, W * 0.08, D * 0.2);
    case 'led-par': return R(-W * 0.42, -D * 0.4, W * 0.84, D * 0.9, W * 0.2) + Ln(-W * 0.38, -D * 0.3, W * 0.38, -D * 0.3) + R(-W * 0.5, -D * 0.1, W * 0.08, D * 0.25) + R(W * 0.42, -D * 0.1, W * 0.08, D * 0.25);
    case 'led-bar': return R(-W / 2, -D / 2, W, D, D * 0.15) + cells(-W / 2, W / 2, 0, D * 0.5, Math.max(4, Math.min(16, Math.round(W / Math.max(D, 0.01) * 0.9))));
    case 'blinder': { const n = W > D * 3 ? 4 : 2; return R(-W / 2, -D / 2, W, D, D * 0.1) + Array.from({ length: n }, (_, i) => C(-W / 2 + ((i + 0.5) * W) / n, 0, Math.min(W / n, D) * 0.36)).join(''); }
    case 'strobe': return R(-W / 2, -D / 2, W, D, D * 0.1) + R(-W * 0.42, -D * 0.5, W * 0.84, D * 0.45) + Ln(-W * 0.36, -D * 0.28, W * 0.36, -D * 0.28);
    case 'house': return C(0, 0, W / 2) + C(0, 0, W * 0.3);
    case 'flood': return R(-W / 2, -D / 2, W, D, D * 0.1) + `<path d="M${f2(-W * 0.44)} ${f2(-D / 2)} L${f2(-W * 0.3)} ${f2(D * 0.2)} L${f2(W * 0.3)} ${f2(D * 0.2)} L${f2(W * 0.44)} ${f2(-D / 2)}" class="sy"/>`;
    default: return R(-W / 2, -D / 2, W, D, W * 0.1);
  }
}

// lettercode als er meer types met dezelfde tekening zijn (A, B, C …)
const CODE = new Map();
// lamp in bovenaanzicht op (x, y), k = mm per meter, ang = draaiing in graden
function topView(t, x, y, k, ang = 0, minSize = 2.6) {
  const { w, d } = dims(t);
  let W = w * k, D = d * k;
  const big = Math.max(W, D);
  if (big < minSize) { W *= minSize / big; D *= minSize / big; }
  const a = (ang * Math.PI) / 180, ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
  const code = CODE.get(t?.id);
  return { svg: `<g transform="translate(${f2(x)} ${f2(y)})${ang ? ` rotate(${f2(ang)})` : ''}">${topShape(t?.kind, W, D)}</g>`
    + (code ? `<text x="${f2(x)}" y="${f2(y + Math.min(W, D) * 0.18 + 0.5)}" class="code" style="font-size:${f2(Math.max(1.3, Math.min(W, D) * 0.45))}px">${code}</text>` : ''), r: Math.max(W, D) / 2, hw: (W * ca + D * sa) / 2, hh: (W * sa + D * ca) / 2 };
}
// icoon voor legenda en tabellen
const symCell = (t, s = 4.4) => `<svg viewBox="-4.4 -4.4 8.8 8.8" width="${s}mm" height="${s}mm">${(() => { const { w, d } = dims(t); return topView(t, 0, 0, 7.6 / Math.max(w, d), 0, 0).svg; })()}</svg>`;

// vooraanzicht van een hangende lamp; top = onderkant truss. Geeft svg en onderkant (mm).
function frontView(t, cx, top, k, minSize = 3) {
  const d0 = dims(t);
  let W = d0.w * k, H = d0.h * k;
  const big = Math.max(W, H);
  if (big < minSize) { W *= minSize / big; H *= minSize / big; }
  const cw = Math.max(0.9, 0.07 * k), ch = Math.max(0.6, 0.05 * k);
  let s = R(cx - cw / 2, top, cw, ch, 0, 'clamp'); // klem direct aan de truss
  const y = top + ch;
  const kind = t?.kind;
  if (kind === 'moving-spot' || kind === 'moving-wash' || kind === 'moving-beam') {
    s += R(cx - W / 2, y, W, H * 0.26, W * 0.06); // voet
    const ay = y + H * 0.26;
    s += `<path d="M${f2(cx - W * 0.44)} ${f2(ay)} L${f2(cx - W * 0.44)} ${f2(ay + H * 0.5)} L${f2(cx - W * 0.34)} ${f2(ay + H * 0.5)} L${f2(cx - W * 0.34)} ${f2(ay + H * 0.08)} L${f2(cx + W * 0.34)} ${f2(ay + H * 0.08)} L${f2(cx + W * 0.34)} ${f2(ay + H * 0.5)} L${f2(cx + W * 0.44)} ${f2(ay + H * 0.5)} L${f2(cx + W * 0.44)} ${f2(ay)} Z" class="sy"/>`; // beugel
    const hy = ay + H * 0.14, hh = H * 0.6;
    if (kind === 'moving-wash') s += R(cx - W * 0.32, hy, W * 0.64, hh, W * 0.2) + C(cx, hy + hh * 0.5, Math.min(W * 0.26, hh * 0.42)) + C(cx, hy + hh * 0.5, Math.min(W * 0.15, hh * 0.25));
    else if (kind === 'moving-beam') s += R(cx - W * 0.26, hy, W * 0.52, hh, W * 0.08) + C(cx, hy + hh * 0.5, Math.min(W * 0.13, hh * 0.25)) + C(cx, hy + hh * 0.5, Math.min(W * 0.05, hh * 0.1), 'syf');
    else s += R(cx - W * 0.3, hy, W * 0.6, hh, W * 0.1) + C(cx, hy + hh * 0.5, Math.min(W * 0.19, hh * 0.32));
    return { svg: s, bottom: hy + hh };
  }
  if (kind === 'led-bar' || kind === 'blinder' || kind === 'strobe' || kind === 'flood') {
    const bh = Math.max(1.2, H * 0.9);
    s += R(cx - W / 2, y, W, bh, bh * 0.1);
    if (kind === 'led-bar') s += cells(cx - W / 2, cx + W / 2, y + bh / 2, bh * 0.5, Math.max(4, Math.min(16, Math.round((W / bh) * 0.9))));
    if (kind === 'blinder') { const n = W > bh * 3 ? 4 : 2; for (let i = 0; i < n; i++) s += C(cx - W / 2 + ((i + 0.5) * W) / n, y + bh / 2, Math.min(W / n, bh) * 0.36); }
    if (kind === 'strobe' || kind === 'flood') s += R(cx - W * 0.42, y + bh * 0.2, W * 0.84, bh * 0.6);
    return { svg: s, bottom: y + bh };
  }
  if (kind === 'house') { s += C(cx, y + W * 0.45, W * 0.45); return { svg: s, bottom: y + W * 0.9 }; }
  // conventioneel (profiel, fresnel, PAR, LED-PAR): beugel + behuizing met lens
  s += `<path d="M${f2(cx - W * 0.46)} ${f2(y + H * 0.62)} L${f2(cx - W * 0.46)} ${f2(y)} L${f2(cx + W * 0.46)} ${f2(y)} L${f2(cx + W * 0.46)} ${f2(y + H * 0.62)}" class="yoke"/>`;
  const by = y + H * 0.12, bh = H * 0.82;
  s += R(cx - W * 0.38, by, W * 0.76, bh, W * (kind === 'profile' ? 0.12 : 0.3));
  s += C(cx, by + bh * 0.5, Math.min(W * 0.28, bh * 0.36));
  if (kind === 'fresnel') s += C(cx, by + bh * 0.5, Math.min(W * 0.17, bh * 0.22));
  return { svg: s, bottom: by + bh };
}

// ---------- gegevens ----------
function collect() {
  const objs = state.doc.objects;
  const fx = fixtures().slice().sort((a, b) => (a.fid || 0) - (b.fid || 0));
  const rigs = objs.filter((o) => o.type === 'truss' || o.type === 'pipe').map((o) => {
    const { p, yaw } = world(o);
    const size = o.type === 'truss' ? (o.size || 0.29) : (o.diameter || 0.048);
    return { o, p, yaw, size, bottom: p.y - size / 2, fx: children(o.id).filter((c) => c.type === 'fixture').sort((a, b) => (a.position?.[0] || 0) - (b.position?.[0] || 0)) };
  }).sort((a, b) => b.p.z - a.p.z);
  const stages = objs.filter((o) => o.type === 'stage');
  const stage = stages[0];
  const stageTop = stage ? (stage.position?.[1] || 0) + (stage.height || 0) : 0;
  const stageFront = stage ? (stage.position?.[2] || 0) + (stage.depth || 0) / 2 : null;
  const types = new Map();
  let weight = 0, power = 0;
  for (const f of fx) {
    const t = getType(f.typeId);
    const k = f.typeId;
    if (!types.has(k)) types.set(k, { t, n: 0 });
    types.get(k).n++;
    weight += t?.physical?.weight || 0;
    power += t?.physical?.power || t?.power || 0;
  }
  const rigWeight = rigs.reduce((a, r) => a + (r.o.type === 'truss' ? (r.o.length || 0) * (r.o.style === 'tri' ? 4.5 : 6) : 0), 0);
  return { objs, fx, rigs, stages, stageTop, stageFront, types, weight, power, rigWeight };
}

const rigOf = (f) => { let p = f.parent ? state.doc.objects.find((o) => o.id === f.parent) : null; return p; };

// ---------- hulp: tekst niet over elkaar ----------
const f2 = (v) => Math.round(v * 100) / 100;
const tw = (s, fs) => String(s).length * fs * 0.56; // geschatte tekstbreedte (mm)
function placer() {
  const R = [];
  const hit = (r) => R.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
  return {
    add: (r) => R.push(r),
    // eerste kandidaat die vrij is, anders de eerste
    pick(cands) { const c = cands.find((r) => !hit(r)) || cands[0]; R.push(c); return c; },
  };
}
// tekstlabel op (cx, baseline) met rechthoek voor de botsingscontrole
const lab = (cx, by, txt, fs, anchor = 'middle') => {
  const w = tw(txt, fs);
  const x = anchor === 'middle' ? cx - w / 2 : anchor === 'end' ? cx - w : cx;
  return { x, y: by - fs * 0.78, w, h: fs * 0.95, tx: cx, ty: by, anchor };
};

// schaal kiezen: tekening (zonder labelruimte rechts) past in het vak
const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500];
function fit(x0, x1, z0, z1, W, H, padR, padB = 8) {
  const need = Math.max((x1 - x0) / (W - padR), (z1 - z0) / (H - padB)) * 1000;
  const scale = SCALES.find((s) => s >= need) || Math.ceil(need / 100) * 100;
  const k = 1000 / scale;
  const ox = (W - padR - (x1 - x0) * k) / 2, oy = (H - padB - (z1 - z0) * k) / 2;
  return { scale, k, X: (x) => f2(ox + (x - x0) * k), Y: (z) => f2(oy + (z - z0) * k) };
}

function extent(d, withDeco) {
  const pts = [];
  d.stages.forEach((s) => { const x = s.position?.[0] || 0, z = s.position?.[2] || 0; pts.push([x - s.width / 2, z - s.depth / 2], [x + s.width / 2, z + s.depth / 2]); });
  d.rigs.forEach((r) => { const L = r.o.length || 0; pts.push([r.p.x - Math.cos(r.yaw) * L / 2, r.p.z + Math.sin(r.yaw) * L / 2], [r.p.x + Math.cos(r.yaw) * L / 2, r.p.z - Math.sin(r.yaw) * L / 2]); });
  d.fx.forEach((f) => { const { p } = world(f); pts.push([p.x, p.z]); });
  if (withDeco) d.objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type)).forEach((o) => { const { p } = world(o); pts.push([p.x - (o.width || 1) / 2, p.z], [p.x + (o.width || 1) / 2, p.z]); });
  if (!pts.length) pts.push([0, 0]);
  return [Math.min(...pts.map((q) => q[0])) - 0.6, Math.max(...pts.map((q) => q[0])) + 0.6, Math.min(...pts.map((q) => q[1])) - 0.6, Math.max(...pts.map((q) => q[1])) + 0.9];
}

// schaalbalk: 5 blokken, samen hooguit ± 45 mm op papier
function scaleBar(x, y, k) {
  const n = 5, step = [10, 5, 2, 1, 0.5].find((s) => n * s * k <= 45) || 0.5, w = step * k;
  const out = [];
  for (let i = 0; i < n; i++) out.push(`<rect x="${f2(x + i * w)}" y="${y}" width="${f2(w)}" height="1.2" class="${i % 2 ? 'sbw' : 'sbb'}"/>`);
  for (let i = 0; i <= n; i++) out.push(`<text x="${f2(x + i * w)}" y="${y + 3.6}" class="t15 c">${String(i * step).replace('.', ',')}</text>`);
  out.push(`<text x="${f2(x + n * w + 2)}" y="${y + 1.1}" class="t15">m</text>`);
  return out.join('');
}


// hartlijn (CL) met symbool boven en onder
function centerLine(X, yTop, yBot) {
  const x = X(0);
  const cl = (y) => `<g class="cl"><text x="${x}" y="${y}" class="t2 c b">C</text><text x="${f2(x + 0.55)}" y="${f2(y + 0.7)}" class="t2 c b">L</text></g>`;
  return `<line x1="${x}" y1="${yTop + 4}" x2="${x}" y2="${yBot - 3}" class="ctr"/>${cl(yTop + 2.6)}${cl(yBot)}`;
}

// positielabels rechts naast de trussen, verschoven als ze elkaar raken
function positionLabels(d, X, Y, pl, sub) {
  const items = d.rigs.map((r) => {
    const L = r.o.length || 0;
    const ex = X(r.p.x + (Math.cos(r.yaw) * L) / 2), ey = Y(r.p.z - (Math.sin(r.yaw) * L) / 2);
    const name = r.o.name || (r.o.type === 'truss' ? 'Truss' : 'Trekstang');
    const s2 = sub(r);
    const w = Math.max(tw(name, 2.3), tw(s2, 1.7)) + 2.4;
    return { ex, ey, name, s2, w, y: ey - 2.9, h: 5.8 };
  }).sort((a, b) => a.ey - b.ey);
  for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + items[i - 1].h + 0.8);
  const bx = Math.max(...items.map((it) => it.ex), 0) + 4;
  return items.map((it) => {
    pl.add({ x: bx, y: it.y, w: it.w, h: it.h });
    const my = it.y + it.h / 2;
    return `<path d="M${f2(it.ex + 0.6)} ${it.ey} L${f2(bx - 1.6)} ${it.ey} L${f2(bx)} ${f2(my)}" class="lead"/>`
      + `<rect x="${f2(bx)}" y="${f2(it.y)}" width="${f2(it.w)}" height="${it.h}" class="pbox"/>`
      + `<text x="${f2(bx + 1.2)}" y="${f2(it.y + 2.5)}" class="t23 b">${esc(it.name)}</text>`
      + `<text x="${f2(bx + 1.2)}" y="${f2(it.y + 4.8)}" class="t17">${esc(it.s2)}</text>`;
  }).join('');
}

function rigShape(r, X, Y, k) {
  const L = (r.o.length || 0) * k, s = Math.max(0.9, Math.min(3, r.size * k));
  const n = Math.max(1, Math.round((r.o.length || 1) / 0.5));
  return `<g transform="translate(${X(r.p.x)} ${Y(r.p.z)}) rotate(${f2((-r.yaw * 180) / Math.PI)})">${r.o.type === 'truss'
    ? `<rect x="${f2(-L / 2)}" y="${f2(-s / 2)}" width="${f2(L)}" height="${f2(s)}" class="truss"/><path d="${Array.from({ length: n }, (_, i) => `M${f2(-L / 2 + (i * L) / n)} ${f2(-s / 2)} L${f2(-L / 2 + ((i + 1) * L) / n)} ${f2(s / 2)}`).join(' ')}" class="lace"/>`
    : `<line x1="${f2(-L / 2)}" y1="0" x2="${f2(L / 2)}" y2="0" class="pipe"/>`}</g>`;
}

const PLOT_ENLARGE = 1.4; // lamptekeningen in de plot iets groter dan schaal, anders onleesbaar op A4
// lampen: symbool + nummer (+ adres), labels zoeken een vrije plek
function fixtureMarks(d, X, Y, k, pl, withAdr) {
  const marks = d.fx.map((f) => {
    const { p } = world(f);
    const t = getType(f.typeId);
    // voorkant naar het focuspunt (bovenaanzicht), anders naar het toneel
    const fc = f.focus;
    const ang = fc && (Math.abs(fc[0] - p.x) + Math.abs(fc[2] - p.z) > 0.05) ? (Math.atan2(fc[0] - p.x, -(fc[2] - p.z)) * 180) / Math.PI : 0;
    const tv = topView(t, X(p.x), Y(p.z), k * PLOT_ENLARGE, ang, 3);
    return { f, t, x: X(p.x), y: Y(p.z), tv };
  });
  marks.forEach((m) => pl.add({ x: m.x - m.tv.hw, y: m.y - m.tv.hh, w: m.tv.hw * 2, h: m.tv.hh * 2 }));
  const out = [];
  marks.forEach((m) => out.push(m.tv.svg));
  marks.forEach(({ f, x, y, tv }) => {
    const id = String(f.fid ?? ''), g = tv.hh + 0.6, gx = tv.hw + 0.6;
    if (id) {
      const c = pl.pick([lab(x, y - g, id, 2.3), lab(x, y + g + 1.8, id, 2.3), lab(x + gx, y + 0.8, id, 2.3, 'start'), lab(x - gx, y + 0.8, id, 2.3, 'end'),
        lab(x + gx, y - g, id, 2.3, 'start'), lab(x - gx, y - g, id, 2.3, 'end'), lab(x, y - g - 2.4, id, 2.3)]);
      out.push(`<text x="${f2(c.tx)}" y="${f2(c.ty)}" class="fid" text-anchor="${c.anchor}">${esc(id)}</text>`);
    }
    if (withAdr && f.universe && f.address) {
      const a = `${f.universe}.${f.address}`;
      const c = pl.pick([lab(x, y + g + 1.5, a, 1.6), lab(x, y - g, a, 1.6), lab(x + gx, y + 2.4, a, 1.6, 'start'), lab(x - gx, y + 2.4, a, 1.6, 'end'), lab(x, y + g + 3.4, a, 1.6)]);
      out.push(`<text x="${f2(c.tx)}" y="${f2(c.ty)}" class="adr" text-anchor="${c.anchor}">${esc(a)}</text>`);
    }
  });
  return out.join('');
}

// ---------- plot (bovenaanzicht) ----------
function plotSvg(d, W, H, simple) {
  const [x0, x1, z0, z1] = extent(d, !simple);
  const { scale, k, X, Y } = fit(x0 - 1.2, x1, z0, z1, W, H, 34);
  const pl = placer();
  const out = [];
  // toneel
  d.stages.forEach((s) => {
    const x = s.position?.[0] || 0, z = s.position?.[2] || 0;
    out.push(`<rect x="${X(x - s.width / 2)}" y="${Y(z - s.depth / 2)}" width="${f2(s.width * k)}" height="${f2(s.depth * k)}" class="stage-s"/>`);
    const t = `${(s.name || 'Toneel').toUpperCase()}  ${mm(s.width)} × ${mm(s.depth)} m`;
    const r = lab(X(x - s.width / 2) + 1.2, Y(z - s.depth / 2) + 2.6, t, 1.7, 'start'); pl.add(r);
    out.push(`<text x="${f2(r.tx)}" y="${f2(r.ty)}" class="t17 g">${esc(t)}</text>`);
  });
  // voorrand
  if (d.stageFront != null) {
    const st = d.stages[0], sx = st?.position?.[0] || 0, hw = (st?.width || 0) / 2;
    out.push(`<line x1="${X(sx - hw)}" y1="${Y(d.stageFront)}" x2="${X(sx + hw)}" y2="${Y(d.stageFront)}" class="front"/>`);
    const r = lab(X(sx - hw) + 1.2, Y(d.stageFront) + 2.6, 'VOORRAND', 1.6, 'start'); pl.add(r);
    out.push(`<text x="${f2(r.tx)}" y="${f2(r.ty)}" class="t17 g">VOORRAND</text>`);
  }
  // wanden, schermen, decor
  if (!simple) d.objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type)).forEach((o) => {
    const { p, yaw } = world(o);
    const w = (o.width || 1) * k, dp = Math.max(0.6, (o.type === 'box' ? (o.depth || 1) : (o.thickness || 0.08)) * k);
    out.push(`<g transform="translate(${X(p.x)} ${Y(p.z)}) rotate(${f2((-yaw * 180) / Math.PI)})"><rect x="${f2(-w / 2)}" y="${f2(-dp / 2)}" width="${f2(w)}" height="${f2(dp)}" class="${o.type === 'box' ? 'deco' : 'wall'}"/></g>`);
    if (o.name) {
      const r = pl.pick([lab(X(p.x), Y(p.z) + (o.type === 'box' ? 0.6 : -1.4), o.name, 1.7), lab(X(p.x), Y(p.z) + 3, o.name, 1.7)]);
      out.push(`<text x="${f2(r.tx)}" y="${f2(r.ty)}" class="t17 g c">${esc(o.name)}</text>`);
    }
  });
  // instrumenten en muzikanten licht op de achtergrond
  if (!simple) d.objs.filter(onStage).forEach((o) => out.push(propMark(o, X, Y, k, true)));
  // maatketen links (afstanden tussen trussen en voorrand)
  {
    const stops = d.rigs.map((r) => r.p.z);
    if (d.stageFront != null) stops.push(d.stageFront);
    const uniq = [...new Set(stops.map((z) => +z.toFixed(3)))].sort((a, b) => a - b);
    const cx = X(x0 - 0.6);
    if (uniq.length > 1) {
      out.push(`<line x1="${cx}" y1="${Y(uniq[0])}" x2="${cx}" y2="${Y(uniq[uniq.length - 1])}" class="dim"/>`);
      uniq.forEach((z) => out.push(`<line x1="${f2(cx - 0.9)}" y1="${f2(Y(z) + 0.9)}" x2="${f2(cx + 0.9)}" y2="${f2(Y(z) - 0.9)}" class="dimk"/><line x1="${cx}" y1="${Y(z)}" x2="${f2(cx + 3)}" y2="${Y(z)}" class="ext"/>`));
      for (let i = 0; i < uniq.length - 1; i++) {
        const m = f2((Y(uniq[i]) + Y(uniq[i + 1])) / 2);
        out.push(`<text x="${f2(cx - 1.2)}" y="${m}" class="t17 c" transform="rotate(-90 ${f2(cx - 1.2)} ${m})">${mm(uniq[i + 1] - uniq[i])}</text>`);
      }
    }
  }
  // rigging + lampen
  d.rigs.forEach((r) => out.push(rigShape(r, X, Y, k)));
  const yTop = 0, yBot = H - 7;
  out.push(centerLine(X, yTop, yBot));
  out.push(positionLabels(d, X, Y, pl, (r) => `${r.o.type === 'truss' ? `${mm(r.o.length)} m · ` : ''}onderkant ${mm(r.bottom)} m`));
  out.push(fixtureMarks(d, X, Y, k, pl, !simple));
  // publiek + schaal
  out.push(`<text x="${X(0)}" y="${H - 1}" class="t2 c b ls">PUBLIEK</text>`);
  out.push(scaleBar(2, H - 4.6, k, scale));
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="plot">${out.join('')}</svg>`, scale };
}

// ---------- podiumplan: instrumenten, muzikanten en podiumspullen ----------
const onStage = (o) => (o.type === 'prop' || o.type === 'person') && !o.hidden;
function propMark(o, X, Y, k, faint = false) {
  const { p, yaw } = world(o);
  return `<g transform="translate(${X(p.x)} ${Y(p.z)}) rotate(${f2((-yaw * 180) / Math.PI)})"${faint ? ' class="faint"' : ''}>${o.type === 'person' ? personSymbol(k) : propSymbol(o.style, propDef(o), k)}</g>`;
}
function podiumSvg(d, items, W, H) {
  const pts = [];
  d.stages.forEach((s) => { const x = s.position?.[0] || 0, z = s.position?.[2] || 0; pts.push([x - s.width / 2, z - s.depth / 2], [x + s.width / 2, z + s.depth / 2]); });
  if (!pts.length) items.forEach((o) => { const { p } = world(o); pts.push([p.x - 1, p.z - 1], [p.x + 1, p.z + 1]); });
  const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
  const { scale, k, X, Y } = fit(Math.min(...xs) - 0.2, Math.max(...xs) + 0.2, Math.min(...zs) - 0.2, Math.max(...zs) + 0.4, W, H, 0);
  const inside = items.filter((o) => { const { p } = world(o); return p.x > Math.min(...xs) - 0.5 && p.x < Math.max(...xs) + 0.5 && p.z > Math.min(...zs) - 0.5 && p.z < Math.max(...zs) + 0.5; });
  const out = d.stages.map((s) => `<rect x="${X((s.position?.[0] || 0) - s.width / 2)}" y="${Y((s.position?.[2] || 0) - s.depth / 2)}" width="${f2(s.width * k)}" height="${f2(s.depth * k)}" class="stage-s"/>`);
  out.push(centerLine(X, 0, H - 7));
  const pl = placer();
  const big = (o) => o.type === 'prop' && propDef(o).w * propDef(o).d > 1;
  inside.sort((a, b) => big(b) - big(a)).forEach((o) => {
    out.push(propMark(o, X, Y, k));
    const { p } = world(o), r = 0.16 * k;
    if (!big(o)) pl.add({ x: X(p.x) - r, y: Y(p.z) - r, w: 2 * r, h: 2 * r });
  });
  inside.forEach((o) => {
    const { p, yaw } = world(o), t = String(items.indexOf(o) + 1), x = X(p.x);
    // hengelstatief: nummer bij de voet (die staat 0,2 m naast het midden)
    const boom = o.style === 'boom', y = Y(p.z - (boom ? 0.2 * Math.cos(yaw) : 0));
    const pd = boom ? { w: 0.3, d: 0.3 } : o.type === 'prop' ? propDef(o) : { w: 0.5, d: 0.3 };
    const g = big(o) ? 0 : (Math.min(pd.w, pd.d) / 2) * k + 0.5, gx = big(o) ? 0 : (Math.max(pd.w, pd.d) / 2) * k + 0.8;
    const c = pl.pick(big(o) ? [lab(x, y + 1, t, 2.6)] : [lab(x + gx, y + 0.8, t, 2.3, 'start'), lab(x - gx, y + 0.8, t, 2.3, 'end'), lab(x, y - g, t, 2.3), lab(x, y + g + 1.8, t, 2.3), lab(x + gx, y - 1.8, t, 2.3, 'start'), lab(x - gx, y - 1.8, t, 2.3, 'end'), lab(x + gx, y + 3.2, t, 2.3, 'start'), lab(x - gx, y + 3.2, t, 2.3, 'end')]);
    out.push(`<text x="${f2(c.tx)}" y="${f2(c.ty)}" class="fid" text-anchor="${c.anchor}">${t}</text>`);
  });
  out.push(`<text x="${X(0)}" y="${H - 1}" class="t2 c b ls">PUBLIEK</text>`, scaleBar(2, H - 4.6, k));
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="plot">${out.join('')}</svg>`, scale };
}

// ---------- vooraanzicht per truss ----------
// maat vanaf het midden van de truss: L = links, R = rechts (gezien vanuit de zaal)
const side = (x) => (Math.abs(x) < 0.005 ? '0,00' : `${x < 0 ? 'L' : 'R'} ${mm(Math.abs(x))}`);

// truss van voren: boven- en onderbuis met diagonalen; lampen hangen er met hun klem direct onder.
// Maten vanaf het midden (0 = hart truss). Geeft { svg, h } (hoogte in mm).
function trussSvg(r, W) {
  const L = r.o.length || 1;
  const k = Math.min((W - 30) / L, 40);
  const x0 = (W - L * k) / 2, xc = W / 2;
  const ty = 12, th = Math.max(1.8, Math.min(5, r.size * k));
  const out = [];
  if (r.o.type === 'truss') {
    const n = Math.max(1, Math.round(L / Math.max(0.25, r.size || 0.29)));
    out.push(`<rect x="${f2(x0)}" y="${ty}" width="${f2(L * k)}" height="${f2(th)}" class="truss"/>`);
    out.push(`<path d="${Array.from({ length: n }, (_, i) => { const a = x0 + (i * L * k) / n, b = x0 + ((i + 1) * L * k) / n; return `M${f2(a)} ${i % 2 ? ty : f2(ty + th)} L${f2(b)} ${i % 2 ? f2(ty + th) : ty}`; }).join(' ')}" class="lace"/>`);
  } else out.push(`<line x1="${f2(x0)}" y1="${f2(ty + th / 2)}" x2="${f2(x0 + L * k)}" y2="${f2(ty + th / 2)}" class="pipe" style="stroke-width:${f2(Math.max(0.6, th * 0.5))}"/>`);
  // hartlijn
  out.push(`<line x1="${f2(xc)}" y1="2" x2="${f2(xc)}" y2="${f2(ty + th + 1.5)}" class="ctr"/><text x="${f2(xc)}" y="1.6" class="t17 c b">CL</text>`);
  // maatlijn vanaf het midden
  const xs = r.fx.map((f) => f.position?.[0] || 0);
  const dy = 7.5;
  const tick = (x) => `<line x1="${f2(x - 0.8)}" y1="${dy + 0.8}" x2="${f2(x + 0.8)}" y2="${dy - 0.8}" class="dimk"/><line x1="${f2(x)}" y1="${dy - 1.4}" x2="${f2(x)}" y2="${dy + 1.4}" class="ext"/>`;
  out.push(`<line x1="${f2(x0)}" y1="${dy}" x2="${f2(x0 + L * k)}" y2="${dy}" class="dim"/>${tick(x0)}${tick(xc)}${tick(x0 + L * k)}`);
  out.push(`<text x="${f2(x0 - 1.6)}" y="${dy + 0.6}" class="t17" text-anchor="end">L ${mm(L / 2)}</text><text x="${f2(x0 + L * k + 1.6)}" y="${dy + 0.6}" class="t17">R ${mm(L / 2)}</text>`);
  const pl = placer();
  pl.add({ x: xc - 1.5, y: 0, w: 3, h: 2 });
  let bottom = ty + th;
  const labels = [];
  r.fx.forEach((f, i) => {
    const t = getType(f.typeId);
    const x = xc + xs[i] * k;
    if (Math.abs(xs[i]) > 0.005) out.push(tick(x));
    const txt = side(xs[i]);
    const c = pl.pick([lab(x, dy - 2.1, txt, 1.6), lab(x, dy - 4.2, txt, 1.6), lab(x, dy + 3.4, txt, 1.6)]);
    out.push(`<text x="${f2(c.tx)}" y="${f2(c.ty)}" class="t16 c">${txt}</text>`);
    const fv = frontView(t, x, ty + th, k);
    out.push(fv.svg);
    labels.push([f, x, fv.bottom]);
    bottom = Math.max(bottom, fv.bottom);
  });
  const pl2 = placer();
  labels.forEach(([f, x, b]) => {
    const id = String(f.fid ?? '');
    const c = pl2.pick([lab(x, b + 2.6, id, 2.2), lab(x, bottom + 2.6, id, 2.2), lab(x, bottom + 5.2, id, 2.2)]);
    out.push(`<text x="${f2(c.tx)}" y="${f2(c.ty)}" class="fid c">${esc(id)}</text>`);
    if (f.universe && f.address) { const a = `${f.universe}.${f.address}`; const c2 = pl2.pick([lab(x, c.ty + 2.1, a, 1.6), lab(x, c.ty + 4.2, a, 1.6)]); out.push(`<text x="${f2(c2.tx)}" y="${f2(c2.ty)}" class="adr c">${a}</text>`); }
  });
  const H = f2(bottom + 8.5);
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="elev">${out.join('')}</svg>`, h: H };
}

// ---------- opmaak ----------
const CSS = `
@page { size: A4 __ORIENT__; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font: 7.5pt/1.3 "Helvetica Neue", Helvetica, Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { position: relative; overflow: hidden; break-after: page; page-break-after: always; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.land .sheet { width: 297mm; height: 210mm; } .port .sheet { width: 210mm; height: 297mm; }
.frame { position: absolute; inset: 8mm; border: 0.7pt solid #000; display: flex; }
.land .frame { flex-direction: row; } .port .frame { flex-direction: column; }
.draw { flex: 1; min-width: 0; min-height: 0; padding: 4mm 4mm 3mm; display: flex; flex-direction: column; overflow: hidden; }
.st { display: flex; align-items: baseline; gap: 4mm; border-bottom: 0.5pt solid #000; padding-bottom: 1.4mm; margin-bottom: 3mm; }
.st h2 { font-size: 10.5pt; font-weight: 700; margin: 0; letter-spacing: .2pt; text-transform: uppercase; }
.st span { color: #444; font-size: 7.5pt; }
/* titelblok */
.tb { display: flex; font-size: 7pt; }
.land .tb { width: 58mm; flex-direction: column; border-left: 0.7pt solid #000; }
.port .tb { height: 38mm; flex-direction: row; border-top: 0.7pt solid #000; }
.tb .c { border-bottom: 0.4pt solid #000; padding: 1.3mm 2mm 1.4mm; }
.port .tb .c { border-bottom: 0; border-right: 0.4pt solid #000; }
.tb .k { font-size: 5.6pt; text-transform: uppercase; letter-spacing: .4pt; color: #555; display: block; margin-bottom: .3mm; }
.tb .v { font-size: 8pt; font-weight: 600; display: block; }
.tb .prod .v { font-size: 11pt; font-weight: 700; line-height: 1.15; }
.tb .grow { flex: 1; min-height: 0; overflow: hidden; }
.tb .two { display: grid; grid-template-columns: 1fr 1fr; } .tb .two > div + div { border-left: 0.4pt solid #000; padding-left: 2mm; }
.tb .two { padding: 0; } .tb .two > div { padding: 1.3mm 2mm 1.4mm; }
.tb .sheetno { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 0; }
.tb .sheetno .v { font-size: 18pt; font-weight: 700; line-height: 1; }
.tb .sheetno .of { font-size: 8pt; color: #444; }
.tb .wl { display: block; border-bottom: 0.4pt solid #888; height: 3.6mm; }
.rev { width: 100%; border-collapse: collapse; font-size: 6pt; }
.rev td, .rev th { border: 0; border-bottom: 0.3pt solid #999; height: 3.4mm; padding: 0 1mm 0 0; text-align: left; font-weight: 400; color: #555; }
.rev th { font-size: 5.4pt; text-transform: uppercase; letter-spacing: .3pt; }
.port .tb .col { display: flex; flex-direction: column; border-right: 0.4pt solid #000; }
.port .tb .col .c { border-right: 0; border-bottom: 0.4pt solid #000; }
.port .tb .col .c:last-child { border-bottom: 0; flex: 1; }
/* legenda */
.key { display: grid; grid-template-columns: 6mm 1fr auto; gap: .6mm 1.4mm; align-items: center; font-size: 6.6pt; }
.key svg { display: block; } .key .n { text-align: right; font-variant-numeric: tabular-nums; }
.key .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.port .keyrow { display: flex; flex-wrap: wrap; gap: 1mm 5mm; margin-top: 2mm; font-size: 6.6pt; }
.port .keyrow span { display: inline-flex; align-items: center; gap: 1.2mm; }
.note { font-size: 6.4pt; color: #444; margin-top: 1.6mm; }
/* tabellen */
table.t { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 7.3pt; }
table.t th { text-align: left; font-size: 5.8pt; font-weight: 600; text-transform: uppercase; letter-spacing: .4pt; color: #333; border-bottom: 0.6pt solid #000; padding: 0 1.2mm 0.9mm; white-space: nowrap; }
table.t td { border-bottom: 0.3pt solid #aaa; padding: 0 1.2mm; height: 4.2mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
table.t .n { text-align: right; font-variant-numeric: tabular-nums; }
table.t td.b { font-weight: 700; } table.t .g { color: #666; }
table.t tr.grp td { font-weight: 700; border-bottom: 0.6pt solid #000; padding-top: 1.6mm; height: 5.4mm; vertical-align: bottom; }
table.t .sym svg { display: block; }
.wr { display: inline-block; width: 100%; border-bottom: 0.4pt solid #888; height: 2.6mm; vertical-align: baseline; }
h3 { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .5pt; margin: 0 0 1.6mm; }
.sec + .sec { margin-top: 5mm; }
.cols { display: flex; gap: 7mm; min-height: 0; } .cols > .main { flex: 1.9; min-width: 0; } .cols > .side { flex: 1; min-width: 0; }
.port .cols { flex-direction: column; gap: 5mm; }
.facts { display: flex; flex-wrap: wrap; gap: .5mm 5mm; font-size: 7pt; color: #222; margin: 0 0 1mm; } .facts b { font-weight: 700; }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); border-top: 0.6pt solid #000; border-bottom: 0.4pt solid #000; margin-bottom: 1.6mm; }
.kpis div { padding: 2.6mm 0 2.4mm 3mm; border-left: 0.3pt solid #aaa; } .kpis div:first-child { border-left: 0; padding-left: 0; }
.kpis b { display: block; font-size: 15pt; font-weight: 700; line-height: 1.1; } .kpis span { font-size: 6pt; text-transform: uppercase; letter-spacing: .4pt; color: #555; }
.kpisub { font-size: 6.8pt; color: #444; margin-bottom: 7mm; }
.blk + .blk { margin-top: 4mm; padding-top: 3mm; border-top: 0.4pt solid #000; }
.blk h4 { font-size: 8.5pt; margin: 0 0 1mm; }
/* tekening */
svg text { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; }
.plot, .elev { display: block; }
.stage { fill: #f5f5f5; stroke: #000; stroke-width: .3; } .stage-s { fill: none; stroke: #000; stroke-width: .25; }
.ps { fill: #fff; stroke: #000; stroke-width: .2; } .psf { fill: #222; stroke: none; } .psl { fill: none; stroke: #000; stroke-width: .3; } .faint { opacity: .35; }
.front { stroke: #000; stroke-width: .25; stroke-dasharray: 1.6 .8; }
.wall { fill: #444; stroke: #000; stroke-width: .15; } .deco { fill: none; stroke: #555; stroke-width: .2; stroke-dasharray: 1 .6; }
.truss { fill: #fff; stroke: #000; stroke-width: .25; } .lace { stroke: #000; stroke-width: .1; fill: none; } .pipe { stroke: #000; stroke-width: .6; }
.sy { fill: #fff; stroke: #000; stroke-width: .25; } .syf { fill: #000; stroke: none; } .syt { text-anchor: middle; font-weight: 700; fill: #000; }
.fid { font-size: 2.3px; font-weight: 700; fill: #000; paint-order: stroke; stroke: #fff; stroke-width: .5px; stroke-linejoin: round; }
.adr { font-size: 1.6px; fill: #333; paint-order: stroke; stroke: #fff; stroke-width: .4px; }
.fid.c, .adr.c { text-anchor: middle; }
.t2 { font-size: 2px; } .t23 { font-size: 2.3px; } .t17 { font-size: 1.7px; } .t15 { font-size: 1.5px; }
.c { text-anchor: middle; } .b { font-weight: 700; } .g { fill: #555; } .ls { letter-spacing: .5px; }
.pbox { fill: #fff; stroke: #000; stroke-width: .25; } .lead { fill: none; stroke: #000; stroke-width: .12; }
.ctr { stroke: #000; stroke-width: .15; stroke-dasharray: 4 .8 .8 .8; }
.dim { stroke: #000; stroke-width: .15; } .dimk { stroke: #000; stroke-width: .25; } .ext { stroke: #000; stroke-width: .1; }
.hang { stroke: #777; stroke-width: .15; stroke-dasharray: .5 .4; }
.clamp { fill: #000; stroke: none; } .yoke { fill: none; stroke: #000; stroke-width: .3; }
.code { font-weight: 700; text-anchor: middle; fill: #000; paint-order: stroke; stroke: #fff; stroke-width: .35px; } .t16 { font-size: 1.6px; }
.sbb { fill: #000; stroke: #000; stroke-width: .15; } .sbw { fill: #fff; stroke: #000; stroke-width: .15; }
`;

const ROW = 4.2; // tabelrij in mm
const th = (cols) => `<colgroup>${cols.map((c) => `<col style="width:${c[1]}">`).join('')}</colgroup><thead><tr>${cols.map((c) => `<th class="${c[2] || ''}">${c[0]}</th>`).join('')}</tr></thead>`;
const table = (cols, rows) => `<table class="t">${th(cols)}<tbody>${rows.join('')}</tbody></table>`;

export function buildPrintHtml({ only = null, orient = 'landscape', patchForm = null } = {}) {
  const land = false; // altijd staand (A4)
  // tekenvak binnen het kader (mm), min. titelblok, marges en bladtitel
  const DW = land ? 281 - 58 - 8 : 194 - 8;
  const DH = land ? 194 - 7 - 9 : 281 - 38 - 7 - 9;
  const want = (k) => !only || only.includes(k);
  const d = collect();
  const tv = state.doc.tour && state.doc.tour.active !== 'master' ? state.doc.tour.versions.find((v) => v.id === state.doc.tour.active) : null;
  const prod = state.doc.name || 'Ontwerp';
  const venue = tv ? `${tv.name}${tv.city ? `, ${tv.city}` : ''}` : '';
  const date = new Date().toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const typesSorted = [...d.types.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n - a.n);
  CODE.clear(); { const byKind = {}; typesSorted.forEach(({ id, t }) => (byKind[t?.kind || '?'] ||= []).push(id)); Object.values(byKind).forEach((ids) => { if (ids.length > 1) ids.forEach((id, i) => CODE.set(id, String.fromCharCode(65 + i))); }); }
  const sheets = []; // { title, sub, scale, body, key }
  const amps = d.power / 230;

  // legenda: per lamptype symbool, naam en aantal
  const keyHtml = () => `<div class="key">${typesSorted.map(({ t, n }) => `${symCell(t)}<span class="nm">${esc(fullName(t))}</span><span class="n">${n}×</span>`).join('')}</div>`;
  const keyRow = () => `<div class="keyrow">${typesSorted.map(({ t, n }) => `<span>${symCell(t)}${n}× ${esc(fullName(t))}</span>`).join('')}</div>`;

  // tabel over meerdere bladen verdelen
  const paged = (title, sub, cols, rows, extraTop = 0) => {
    const per = Math.max(5, Math.floor((DH - 6 - extraTop) / ROW));
    if (!rows.length) { sheets.push({ title, sub, body: '<p>Nog niets.</p>' }); return; }
    for (let i = 0; i < rows.length; i += per) sheets.push({ title: i ? `${title} (vervolg)` : title, sub, body: table(cols, rows.slice(i, i + per)) });
  };

  // 1. overzicht
  if (want('cover')) sheets.push({ title: 'Overzicht', sub: '', cover: true });

  // 2. hoofdplot (één blad): trussen, lampen, decor, hart-op-hartmaten en adressen
  const keyH = Math.ceil(typesSorted.length / 3) * 5.6 + 6;
  if (want('plot')) { const p = plotSvg(d, DW, DH - (land ? 0 : keyH), false); sheets.push({ title: 'Plot', sub: 'bovenaanzicht · lampnummer, universe.adres en hart-op-hartmaten in meters', scale: p.scale, body: p.svg + (land ? '' : keyRow()), key: true }); }

  // podiumplan: tekening met nummers + lijst van alles wat op het podium staat
  const podium = d.objs.filter(onStage);
  if (want('podium') && podium.length) {
    // van links naar rechts per plek leest het makkelijkst: volgorde van het ontwerp aanhouden
    const cols = [['Nr', '7%', 'n'], ['Naam', '45%'], ['Maat (b × d)', '16%', 'n'], ['Vanaf midden', '16%', 'n'], ['Achter voorrand', '16%', 'n']];
    const rows = podium.map((o, i) => { const { p } = world(o); const pd = o.type === 'prop' ? propDef(o) : null; return `<tr><td class="n b">${i + 1}</td><td>${esc(o.name || pd?.name || 'Persoon')}</td><td class="n">${pd ? `${mm(pd.w)} × ${mm(pd.d)}` : '—'}</td><td class="n">${side(p.x)}</td><td class="n">${d.stageFront != null ? mm(d.stageFront - p.z) : '—'}</td></tr>`; });
    const drawH = 127, first = Math.max(3, Math.floor((DH - drawH - 12) / ROW)), per = Math.floor((DH - 6) / ROW);
    const p = podiumSvg(d, podium, DW, drawH);
    const sub = 'gezien vanuit de zaal · maten in meters';
    sheets.push({ title: 'Podiumplan', sub, scale: p.scale, body: p.svg + `<div style="margin-top:4mm">${table(cols, rows.slice(0, first))}</div>` });
    for (let i = first; i < rows.length; i += per) sheets.push({ title: 'Podiumplan (vervolg)', sub, body: table(cols, rows.slice(i, i + per)) });
  }

  // 3. vooraanzichten, meerdere trussen per blad
  if (want('truss')) {
    const rigs = d.rigs.filter((r) => r.fx.length);
    const blocks = [];
    rigs.forEach((r) => {
      const above = d.stages.length ? r.bottom - d.stageTop : null;
      const fromFront = d.stageFront != null ? d.stageFront - r.p.z : null;
      const w = r.fx.reduce((a, f) => a + (getType(f.typeId)?.physical?.weight || 0), 0);
      const facts = `<div class="facts"><span>Lengte <b>${mm(r.o.length)} m</b></span><span>Onderkant <b>${mm(r.bottom)} m</b></span>${above != null ? `<span>Boven toneel <b>${mm(above)} m</b></span>` : ''}${fromFront != null ? `<span>${fromFront >= 0 ? `<b>${mm(fromFront)} m</b> achter voorrand` : `<b>${mm(-fromFront)} m</b> vóór voorrand`}</span>` : ''}<span><b>${r.fx.length}</b> lampen${w ? `, ${Math.round(w)} kg` : ''}</span><span>Gemeten: ${r.o.measured ? `<b>${esc(r.o.measured)}</b>` : '<span class="wr" style="width:20mm"></span>'}</span></div>`;
      const ts = trussSvg(r, DW);
      // alleen de tekening; de lampen per trek staan in de fixturelijst
      blocks.push({ name: r.o.name || 'Truss', h: 4.5 + 5 + ts.h, html: `<div class="blk"><h4>${esc(r.o.name || 'Truss')}</h4>${facts}${ts.svg}</div>` });
    });
    let cur = [], names = [], used = 0;
    const flush = () => { if (cur.length) sheets.push({ title: 'Vooraanzichten', list: [...new Set(names)].join(', '), sub: 'gezien vanuit de zaal · maten in meters vanaf het midden van de truss (L = links, R = rechts)', body: cur.join('') }); cur = []; names = []; used = 0; };
    blocks.forEach((b) => { if (used && used + 7 + b.h > DH) flush(); cur.push(b.html); names.push(b.name); used += (used ? 7 : 0) + b.h; });
    flush();
  }

  // 4. maten
  const others = d.objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type));
  const wcell = (v) => (v ? esc(v) : '<span class="wr"></span>');
  if (want('maten')) sheets.push({ title: 'Maten', sub: 'in meters · kolom Gemeten invullen in de zaal', body: [
    d.stages.length ? `<div class="sec"><h3>Toneel</h3>${table([['Naam', '30%'], ['Breedte', '14%', 'n'], ['Diepte', '14%', 'n'], ['Hoogte vloer', '14%', 'n'], ['Gemeten', '28%']], d.stages.map((s) => `<tr><td class="b">${esc(s.name || 'Toneel')}</td><td class="n">${mm(s.width)}</td><td class="n">${mm(s.depth)}</td><td class="n">${mm((s.position?.[1] || 0) + (s.height || 0))}</td><td>${wcell(s.measured)}</td></tr>`))}</div>` : '',
    `<div class="sec"><h3>Rigging, van achter naar voor</h3>${table([['Naam', '20%'], ['Lengte', '9%', 'n'], ['Onderkant', '10%', 'n'], ['Boven toneel', '11%', 'n'], ['Vanaf voorrand', '12%', 'n'], ['Tot volgende', '11%', 'n'], ['Lampen', '8%', 'n'], ['Gemeten', '19%']],
      d.rigs.map((r, i) => { const nx = d.rigs[i + 1]; const ff = d.stageFront != null ? d.stageFront - r.p.z : null; return `<tr><td class="b">${esc(r.o.name || '')}</td><td class="n">${mm(r.o.length)}</td><td class="n">${mm(r.bottom)}</td><td class="n">${d.stages.length ? mm(r.bottom - d.stageTop) : '—'}</td><td class="n">${ff != null ? mm(ff) : '—'}</td><td class="n">${nx ? mm(r.p.z - nx.p.z) : '—'}</td><td class="n">${r.fx.length}</td><td>${wcell(r.o.measured)}</td></tr>`; }))}</div>`,
    others.length ? `<div class="sec"><h3>Decor, wanden en schermen</h3>${table([['Naam', '30%'], ['Breedte', '11%', 'n'], ['Hoogte', '11%', 'n'], ['Diepte', '11%', 'n'], ['Staat op', '11%', 'n'], ['Gemeten', '26%']], others.map((o) => `<tr><td>${esc(o.name || o.type)}</td><td class="n">${mm(o.width)}</td><td class="n">${mm(o.height)}</td><td class="n">${o.depth ? mm(o.depth) : '—'}</td><td class="n">${mm(o.position?.[1])}</td><td>${wcell(o.measured)}</td></tr>`))}</div>` : '',
    (state.doc.notes || []).length ? `<div class="sec"><h3>Eigen maten en notities</h3>${table([['Omschrijving', '45%'], ['Waarde', '55%']], state.doc.notes.map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(x.value)}</td></tr>`))}</div>` : '',
  ].join('') });

  // 5. fixturelijst
  // per trek (van voor naar achter), op elke trek van links naar rechts; daarna lampen op de vloer of elders
  if (want('fixtures')) {
    const row = (f, onRig) => { const t = getType(f.typeId); return `<tr><td class="n b">${esc(f.fid ?? '')}</td><td class="sym">${symCell(t, 4.4)}</td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td><td class="n">${f.universe && f.address ? `${f.universe}.${f.address}` : '—'}</td><td class="n">${onRig ? side(f.position?.[0] || 0) : '—'}</td><td class="n">${t?.physical?.weight ? mm(t.physical.weight) : '—'}</td><td>${f.measured || f.note ? esc(f.measured || f.note) : ''}</td></tr>`; };
    const rows = [];
    const seen = new Set();
    d.rigs.filter((r) => r.fx.length).forEach((r) => {
      const w = r.fx.reduce((a, f) => a + (getType(f.typeId)?.physical?.weight || 0), 0);
      rows.push(`<tr class="grp"><td colspan="4">${esc(r.o.name || 'Truss')}</td><td colspan="4" class="g" style="font-weight:400">onderkant ${mm(r.bottom)} m · ${r.fx.length} lampen${w ? ` · ${Math.round(w)} kg` : ''}</td></tr>`);
      r.fx.forEach((f) => { seen.add(f.id); rows.push(row(f, true)); });
    });
    const rest = d.fx.filter((f) => !seen.has(f.id));
    if (rest.length) { rows.push(`<tr class="grp"><td colspan="8">Vloer en overige posities</td></tr>`); rest.forEach((f) => rows.push(row(f, false))); }
    paged('Fixturelijst', `${d.fx.length} lampen, per trek van links naar rechts (gezien vanuit de zaal)`,
      [['Nr', '7%', 'n'], ['', '5%'], ['Lamp', '30%'], ['Mode', '17%'], ['Adres', '9%', 'n'], ['Vanaf midden', '11%', 'n'], ['Kg', '7%', 'n'], ['Opmerking', '14%']], rows);
  }

  // 6. patch
  const unis = [...new Set(d.fx.filter((f) => f.universe && f.address).map((f) => f.universe))].sort((a, b) => a - b);
  if (want('patch')) {
    const rows = [];
    unis.forEach((u) => {
      const list = d.fx.filter((f) => f.universe === u && f.address).sort((a, b) => a.address - b.address);
      const used = list.reduce((a, f) => a + footprint(f), 0);
      rows.push(`<tr class="grp"><td colspan="3">Universe ${u}</td><td colspan="3" class="g" style="font-weight:400">${used} van 512 kanalen in gebruik</td></tr>`);
      list.forEach((f) => { const t = getType(f.typeId); rows.push(`<tr><td class="n b">${f.address}</td><td class="n">${f.address + footprint(f) - 1}</td><td class="n">${esc(f.fid ?? '')}</td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td><td class="n">${footprint(f)}</td></tr>`); });
    });
    paged('Patch', 'per universe, op adres', [['Adres', '9%', 'n'], ['t/m', '9%', 'n'], ['Nr', '9%', 'n'], ['Lamp', '38%'], ['Mode', '25%'], ['Kan.', '10%', 'n']], rows);
  }

  // 7. tour: paklijst over alle zalen + per extra zaal de verschillen met de main
  const T = state.doc.tour;
  if (want('tour') && T && T.versions.length > 1) {
    const vs = T.versions;
    const main = vs.find((v) => v.id === 'master');
    const extras = vs.filter((v) => v.id !== 'master');
    const countBy = (list) => { const m = new Map(); list.filter((o) => o.type === 'fixture').forEach((o) => m.set(o.typeId, (m.get(o.typeId) || 0) + 1)); return m; };
    const counts = vs.map((v) => countBy(objectsOf(v)));
    const ids = [...new Set(counts.flatMap((m) => [...m.keys()]))].sort((a, b) => (counts[0].get(b) || 0) - (counts[0].get(a) || 0));
    // paklijst: per type het aantal per zaal; 'mee' = het hoogste aantal (wat er in de truck moet)
    const per = 5;
    for (let s0 = 0; s0 < vs.length; s0 += per) {
      const part = vs.slice(s0, s0 + per);
      const w = Math.floor(44 / part.length);
      const cols = [['', '5%'], ['Lamp', '29%'], ['Mode', '14%'], ...part.map((v) => [esc(v.id === 'master' ? 'Main' : v.name), `${w}%`, 'n']), ['Mee', `${8 + (44 - w * part.length)}%`, 'n']];
      const rows = ids.map((id) => { const t = getType(id); const mx = Math.max(...counts.map((m) => m.get(id) || 0)); return `<tr><td class="sym">${symCell(t, 4.4)}</td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td>${part.map((v) => { const n = counts[vs.indexOf(v)].get(id) || 0; const m0 = counts[0].get(id) || 0; return `<td class="n${n !== m0 && v.id !== 'master' ? ' b' : ''}">${n || '—'}</td>`; }).join('')}<td class="n b">${mx}</td></tr>`; });
      rows.push(`<tr class="grp"><td colspan="3">Totaal lampen</td>${part.map((v) => `<td class="n">${[...counts[vs.indexOf(v)].values()].reduce((a, b) => a + b, 0)}</td>`).join('')}<td class="n">${ids.reduce((a, id) => a + Math.max(...counts.map((m) => m.get(id) || 0)), 0)}</td></tr>`);
      sheets.push({ title: s0 ? 'Tour: paklijst (vervolg)' : 'Tour: paklijst', sub: 'aantal lampen per zaal · Mee = wat er in de truck moet (hoogste aantal) · vet = anders dan de main', body: table(cols, rows) + `<p style="margin-top:3mm">Main${main?.name && !/^(main|masterrig)$/i.test(main.name) ? `: <b>${esc(main.name)}</b>` : ''} · extra zalen: ${extras.map((v) => esc(`${v.name}${v.city ? ` (${v.city})` : ''}${v.date ? ` ${new Date(v.date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}` : ''}`)).join(', ')}</p>` });
    }
    // per extra zaal: verschillen (om af te vinken), aantallen die afwijken, notities
    const KN = { missing: 'Ontbreekt', type: 'Ander type', extra: 'Extra', patch: 'Patch', moved: 'Verplaatst', rig: 'Truss' };
    extras.forEach((v) => {
      const diff = compare(objectsOf(main), objectsOf(v));
      const ci = counts[vs.indexOf(v)];
      const dif = ids.filter((id) => (ci.get(id) || 0) !== (counts[0].get(id) || 0));
      const vname = `${v.name}${v.city ? `, ${v.city}` : ''}`;
      const head = `<div class="sec"><h3>${esc(vname)}${v.date ? ` · ${esc(new Date(v.date).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}` : ''}</h3>${v.notes ? `<p>${esc(v.notes).replace(/\n/g, '<br>')}</p>` : ''}</div>`
        + (dif.length ? `<div class="sec"><h3>Aantallen anders dan de main</h3>${table([['Lamp', '50%'], ['Main', '15%', 'n'], ['Hier', '15%', 'n'], ['Verschil', '20%', 'n']], dif.map((id) => { const a = counts[0].get(id) || 0, b = ci.get(id) || 0; return `<tr><td>${esc(fullName(getType(id)))} <span class="g">${esc(modeOf(getType(id)))}</span></td><td class="n">${a}</td><td class="n">${b}</td><td class="n b">${b - a > 0 ? '+' : ''}${b - a}</td></tr>`; }))}</div>` : '');
      const rows = diff.map((r) => `<tr><td class="b">${KN[r.kind] || r.kind}</td><td>${esc(r.text)}</td><td><span class="wr" style="width:6mm"></span></td></tr>`);
      sheets.push({ title: `Zaal: ${v.name}`, venue: vname, sub: diff.length ? `${diff.length} verschil${diff.length === 1 ? '' : 'len'} met de main · laatste kolom afvinken in de zaal` : 'precies gelijk aan de main', body: head + (rows.length ? `<div class="sec"><h3>Verschillen met de main</h3>${table([['Soort', '14%'], ['Wat', '76%'], ['✓', '10%']], rows)}</div>` : '<p>Geen verschillen: alles hangt zoals in de main.</p>') });
    });
  }

  // 8. invul-patchlijst (om in te scannen)
  if (patchForm) {
    patchForm.pages.forEach((rows, i) => sheets.push({ title: 'Patchlijst invullen', sub: 'rondje zwart maken: OK = klopt · Weg = hangt er niet · anders het echte adres', body: sheetSvg(rows, { jobId: patchForm.jobId, page: i, pages: patchForm.pages.length }) }));
  }

  // overzicht pas nu invullen: dan zijn de bladnummers bekend
  const N = sheets.length;
  const cover = sheets.find((s) => s.cover);
  if (cover) {
    const kw = (d.power / 1000).toFixed(1).replace('.', ',');
    const kpis = [[`${d.fx.length}`, 'lampen'], [`± ${Math.round(d.weight + d.rigWeight)} kg`, 'totaal gewicht'], [`${kw} kW`, 'vermogen'], [`± ${Math.ceil(amps / 3)} A`, 'per fase (3 × 230 V)']];
    const lampRows = typesSorted.map(({ t, n }) => `<tr><td class="sym">${symCell(t, 4.4)}</td><td class="n b">${n}×</td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td><td class="n">${t?.channels?.length || ''}</td><td class="n">${t?.physical?.power || t?.power ? Math.round((t.physical?.power || t.power) * n) : '—'}</td></tr>`);
    const dwg = sheets.map((s, i) => `<tr><td class="n b">${i + 1}</td><td>${esc(s.title)}${s.list ? `<span class="g"> · ${esc(s.list)}</span>` : ''}</td><td class="n g">${s.scale ? `1:${s.scale}` : ''}</td></tr>`);
    cover.body = `<div class="kpis">${kpis.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <div class="kpisub">Lampen ${Math.round(d.weight)} kg + truss ± ${Math.round(d.rigWeight)} kg (schatting) · 1 fase ± ${Math.ceil(amps)} A · ${d.rigs.length} trussen en trekstangen · ${unis.length} universe${unis.length === 1 ? '' : 's'}</div>
      <div class="sec"><h3>Lampen</h3>${table([['', '6%'], ['Aantal', '9%', 'n'], ['Lamp', '40%'], ['Mode', '25%'], ['Kan.', '8%', 'n'], ['W', '12%', 'n']], lampRows)}</div>
      <div class="sec"><h3>Tekeningen</h3>${table([['Blad', '9%', 'n'], ['Inhoud', '76%'], ['Schaal', '15%', 'n']], dwg)}</div>`;
  }

  const titleBlock = (s, i) => {
    const prodC = `<div class="c prod"><span class="k">Productie</span><span class="v">${esc(prod)}</span></div>`;
    const vn = s.venue || venue;
    const venueC = `<div class="c"><span class="k">Zaal</span>${vn ? `<span class="v">${esc(vn)}</span>` : '<span class="wl"></span>'}</div>`;
    const sheetC = `<div class="c"><span class="k">Blad</span><span class="v">${esc(s.title)}</span></div>`;
    const sdC = `<div class="c two"><div><span class="k">Schaal</span><span class="v">${s.scale ? `1:${s.scale}` : '—'}</span></div><div><span class="k">Datum</span><span class="v">${date}</span></div></div>`;
    const dsgC = `<div class="c"><span class="k">Lichtontwerp</span><span class="wl"></span></div>`;
    const revC = `<div class="c"><span class="k">Revisies</span><table class="rev"><tr><th style="width:12%">Nr</th><th style="width:28%">Datum</th><th>Omschrijving</th></tr><tr><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td></tr></table></div>`;
    const noC = `<div class="c sheetno"><div><span class="k">Blad nr.</span><span class="v">${i + 1}</span></div><span class="of">van ${N}</span></div>`;
    if (land) return `<div class="tb">${s.key ? `<div class="c grow"><span class="k">Symbolen</span>${keyHtml()}<div class="note">Vet = lampnummer${CODE.size ? ' · letter = type' : ''}${s.title === 'Plot' ? ' · klein = universe.adres' : ''}. Lampen 1,4× groter getekend dan schaal.</div></div>` : '<div class="grow"></div>'}${prodC}${venueC}${sheetC}${sdC}${dsgC}${revC}${noC}</div>`;
    return `<div class="tb"><div class="col" style="flex:1.3">${prodC}${venueC}</div><div class="col" style="flex:1.1">${sheetC}${sdC}</div><div class="col" style="flex:1.2">${dsgC}${revC}</div><div class="col" style="flex:.8;border-right:0">${noC}</div></div>`;
  };

  const html = sheets.map((s, i) => `<section class="sheet"><div class="frame"><div class="draw"><div class="st"><h2>${esc(s.title)}</h2>${s.sub ? `<span>${esc(s.sub)}</span>` : ''}</div>${s.body || ''}</div>${titleBlock(s, i)}</div></section>`).join('\n');
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>${esc(prod)}${venue ? ` – ${esc(venue)}` : ''} – bouwschema</title><style>${CSS.replace('__ORIENT__', land ? 'landscape' : 'portrait')}</style></head><body class="${land ? 'land' : 'port'}">${html}</body></html>`;
}
export const SECTIONS = [
  ['cover', 'Voorblad (totalen, lampen, tekeningenlijst)'],
  ['plot', 'Plot (bovenaanzicht met maten, decor en adressen)'],
  ['truss', 'Vooraanzichten (alle trekken onder elkaar)'],
  ['podium', 'Podiumplan (instrumenten)'],
  ['maten', 'Maten'],
  ['fixtures', 'Fixturelijst per trek'],
  ['patch', 'Patch per universe'],
  ['tour', 'Tour: paklijst en verschillen per extra zaal'],
];

// Keuzevenster: welke pagina's (papier is altijd A4 staand). preset = vooraf aangevinkte onderdelen.
export async function printPlan({ only = null } = {}) {
  const { h, modal } = await import('../ui/dom.js');
  const { getPrefs, setPref } = await import('../core/prefs.js');
  const saved = getPrefs().print || {};
  const orient = 'portrait'; // altijd staand
  const pick = new Set(only || saved.sections || SECTIONS.map((x) => x[0]));
  if (!only && saved.sections && !saved.podium) pick.add('podium'); // nieuw onderdeel: eerste keer aan bij een oude keuze
  modal({
    title: 'Bouwschema afdrukken (PDF, A4 staand)',
    body: h('div', { class: 'print-form' },
      h('div', { class: 'print-secs' }, ...SECTIONS.filter(([k]) => k !== 'tour' || (state.doc.tour?.versions?.length || 0) > 1).map(([k, t]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pick.has(k), onchange: (e) => (e.target.checked ? pick.add(k) : pick.delete(k)) }), t)))),
    actions: [{ label: 'Annuleren' }, { label: 'PDF maken', primary: true, onClick: () => {
      const sections = SECTIONS.map((x) => x[0]).filter((k) => pick.has(k));
      if (!only) setPref('print', { orient, sections, podium: true }); else setPref('print', { ...saved, orient });
      makePdf({ only: sections, orient });
    } }],
  });
}

async function makePdf({ only, orient, patchForm = null, suffix = 'bouwschema' }) {
  const html = buildPrintHtml({ only, orient, patchForm });
  const tv2 = state.doc.tour && state.doc.tour.active !== 'master' ? state.doc.tour.versions.find((v) => v.id === state.doc.tour.active) : null;
  const name = `${state.doc.name || 'Ontwerp'}${tv2 ? ` - ${tv2.name}` : ''} - ${suffix}.pdf`;
  if (window.rigview?.printPdf) return window.rigview.printPdf({ html, defaultName: name });
  // browser: printvenster
  const w = window.open('', '_blank');
  if (!w) return null;
  w.document.write(html); w.document.close();
  setTimeout(() => w.print(), 400);
  return true;
}

// Tourboek: het volledige bouwschema van de main, daarna de paklijst en per extra zaal de verschillen
export async function printTourBook() {
  const T = state.doc.tour;
  const { toast } = await import('../ui/dom.js');
  if (!T || T.versions.length < 2) return toast('Voeg eerst een extra zaal toe in het venster Tour');
  if (T.active !== 'master') {
    const { switchTo } = await import('../ui/tourPanel.js');
    switchTo('master');
    toast('Gewisseld naar de main voor het tourboek');
  }
  return makePdf({ only: SECTIONS.map((x) => x[0]), orient: 'portrait', suffix: 'tourboek' });
}

// Lijst voor de invul-patchlijst: per trek van voor naar achter, op de trek van links naar rechts,
// daarna de lampen op de vloer. Zo loop je in de zaal één keer langs alle lampen.
export function patchFormRows() {
  const d = collect();
  const out = [];
  const seen = new Set();
  d.rigs.forEach((r) => r.fx.forEach((f) => { seen.add(f.id); out.push({ f, where: `${r.o.name || 'Truss'} · ${side(f.position?.[0] || 0)}` }); }));
  d.fx.filter((f) => !seen.has(f.id)).forEach((f) => out.push({ f, where: 'vloer / overig' }));
  return out.map(({ f, where }) => { const t = getType(f.typeId); return { id: f.id, fid: f.fid, name: `${fullName(t)} · ${modeOf(t)}`, where, universe: f.universe, address: f.address }; });
}

export async function printPatchForm() {
  const { FORM } = await import('./patchForm.js');
  const { toast } = await import('../ui/dom.js');
  const rows = patchFormRows();
  if (!rows.length) return toast('Nog geen lampen in dit ontwerp');
  const pages = [];
  for (let i = 0; i < rows.length; i += FORM.rows) pages.push(rows.slice(i, i + FORM.rows));
  const jobId = 1 + Math.floor(Math.random() * 65534);
  const T = state.doc.tour;
  const job = { jobId, date: new Date().toISOString(), version: T?.active || 'master', versionName: T ? (T.versions.find((v) => v.id === T.active)?.name || '') : '', pages: pages.map((p) => p.map((r) => ({ id: r.id, fid: r.fid, universe: r.universe, address: r.address }))) };
  state.doc.patchForms = [...(state.doc.patchForms || []).slice(-29), job];
  const { setDirty } = await import('../core/store.js');
  setDirty(true);
  return makePdf({ only: ['none'], orient: 'portrait', patchForm: { jobId, pages }, suffix: 'invul-patchlijst' });
}
