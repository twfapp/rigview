// RigView – Bouwschema als PDF (altijd A4, wit, om te printen).
// Pagina's: voorblad met totalen · plot (bovenaanzicht, vector) · per truss een vooraanzicht met
// posities vanaf links · maten · fixturelijst · patch per universe.
// De tekeningen zijn SVG (scherp op elke printer). In de Mac-app maakt Electron er een PDF van;
// in de browser gaat het via het printvenster.
import * as THREE from 'three';
import { state, fixtures, getType, children, footprint } from '../core/store.js';
import { KINDS } from '../core/library.js';
import { ctx } from '../app/context.js';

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

// ---------- symbolen per soort lamp (plot) ----------
function symbol(kind, x, y, s) {
  const r = s / 2;
  switch (kind) {
    case 'moving-spot': return `<circle cx="${x}" cy="${y}" r="${r}" class="sy"/><path d="M${x - r * 0.55} ${y + r * 0.55} L${x} ${y - r * 0.7} L${x + r * 0.55} ${y + r * 0.55} Z" class="syf"/>`;
    case 'moving-wash': return `<circle cx="${x}" cy="${y}" r="${r}" class="sy"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" class="sy"/>`;
    case 'moving-beam': return `<circle cx="${x}" cy="${y}" r="${r}" class="sy"/><circle cx="${x}" cy="${y}" r="${r * 0.4}" class="syf"/>`;
    case 'profile': return `<rect x="${x - r * 0.55}" y="${y - r * 1.1}" width="${r * 1.1}" height="${r * 2.2}" rx="${r * 0.15}" class="sy"/><line x1="${x - r * 0.55}" y1="${y - r * 0.5}" x2="${x + r * 0.55}" y2="${y - r * 0.5}" class="sy"/>`;
    case 'fresnel': return `<rect x="${x - r * 0.8}" y="${y - r}" width="${r * 1.6}" height="${r * 2}" rx="${r * 0.3}" class="sy"/><circle cx="${x}" cy="${y - r * 0.35}" r="${r * 0.4}" class="sy"/>`;
    case 'par': case 'led-par': return `<circle cx="${x}" cy="${y}" r="${r * 0.85}" class="sy"/>${kind === 'led-par' ? `<text x="${x}" y="${y + r * 0.28}" class="syt" font-size="${r * 0.8}">L</text>` : ''}`;
    case 'led-bar': return `<rect x="${x - r * 1.6}" y="${y - r * 0.35}" width="${r * 3.2}" height="${r * 0.7}" class="sy"/>`;
    case 'blinder': return `<rect x="${x - r}" y="${y - r * 0.6}" width="${r * 2}" height="${r * 1.2}" class="sy"/><circle cx="${x - r * 0.45}" cy="${y}" r="${r * 0.3}" class="sy"/><circle cx="${x + r * 0.45}" cy="${y}" r="${r * 0.3}" class="sy"/>`;
    case 'strobe': return `<rect x="${x - r * 1.2}" y="${y - r * 0.5}" width="${r * 2.4}" height="${r}" class="sy"/><path d="M${x - r * 0.2} ${y - r * 0.4} L${x + r * 0.1} ${y} L${x - r * 0.1} ${y} L${x + r * 0.2} ${y + r * 0.4}" class="sy"/>`;
    case 'house': return `<circle cx="${x}" cy="${y}" r="${r * 0.8}" class="sy"/><line x1="${x - r * 0.5}" y1="${y - r * 0.5}" x2="${x + r * 0.5}" y2="${y + r * 0.5}" class="sy"/><line x1="${x + r * 0.5}" y1="${y - r * 0.5}" x2="${x - r * 0.5}" y2="${y + r * 0.5}" class="sy"/>`;
    case 'flood': return `<rect x="${x - r}" y="${y - r * 0.7}" width="${r * 2}" height="${r * 1.4}" class="sy"/><line x1="${x - r}" y1="${y + r * 0.2}" x2="${x + r}" y2="${y + r * 0.2}" class="sy"/>`;
    default: return `<rect x="${x - r * 0.7}" y="${y - r * 0.7}" width="${r * 1.4}" height="${r * 1.4}" class="sy"/>`;
  }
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

// ---------- plot (bovenaanzicht) ----------
function plotSvg(d, W = 274, H = 150) {
  // bereik: toneel, rigging, wanden, decor, fixtures
  const pts = [];
  const add = (x, z) => pts.push([x, z]);
  d.stages.forEach((s) => { const x = s.position?.[0] || 0, z = s.position?.[2] || 0; add(x - s.width / 2, z - s.depth / 2); add(x + s.width / 2, z + s.depth / 2); });
  d.rigs.forEach((r) => { const L = r.o.length || 0; add(r.p.x - Math.cos(r.yaw) * L / 2, r.p.z + Math.sin(r.yaw) * L / 2); add(r.p.x + Math.cos(r.yaw) * L / 2, r.p.z - Math.sin(r.yaw) * L / 2); });
  d.fx.forEach((f) => { const { p } = world(f); add(p.x, p.z); });
  d.objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type)).forEach((o) => { const { p } = world(o); add(p.x - (o.width || 1) / 2, p.z); add(p.x + (o.width || 1) / 2, p.z); });
  if (!pts.length) add(0, 0);
  let x0 = Math.min(...pts.map((q) => q[0])) - 1, x1 = Math.max(...pts.map((q) => q[0])) + 1;
  let z0 = Math.min(...pts.map((q) => q[1])) - 1, z1 = Math.max(...pts.map((q) => q[1])) + 1;
  // schaal: mm op papier per meter → standaardschaal 1:25 … 1:500
  const need = Math.max((x1 - x0) / W, (z1 - z0) / H) * 1000; // 1:need
  const scale = [25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500].find((s) => s >= need) || Math.ceil(need / 100) * 100;
  const k = 1000 / scale; // mm per meter
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const X = (x) => W / 2 + (x - cx) * k, Y = (z) => H / 2 + (z - cz) * k; // zaal (+z) onderaan
  const out = [];
  // raster per meter (licht)
  for (let gx = Math.ceil(cx - W / 2 / k); gx <= cx + W / 2 / k; gx++) out.push(`<line x1="${X(gx)}" y1="0" x2="${X(gx)}" y2="${H}" class="grid${gx === 0 ? ' axis' : ''}"/>`);
  for (let gz = Math.ceil(cz - H / 2 / k); gz <= cz + H / 2 / k; gz++) out.push(`<line x1="0" y1="${Y(gz)}" x2="${W}" y2="${Y(gz)}" class="grid"/>`);
  // toneel
  d.stages.forEach((s) => {
    const x = s.position?.[0] || 0, z = s.position?.[2] || 0;
    out.push(`<rect x="${X(x - s.width / 2)}" y="${Y(z - s.depth / 2)}" width="${s.width * k}" height="${s.depth * k}" class="stage"/>`);
    out.push(`<text x="${X(x - s.width / 2) + 1.5}" y="${Y(z + s.depth / 2) - 1.5}" class="lbl">${esc(s.name || 'Toneel')} · ${mm(s.width)} × ${mm(s.depth)} m</text>`);
  });
  // wanden, schermen, decor
  d.objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type)).forEach((o) => {
    const { p, yaw } = world(o);
    const w = (o.width || 1) * k, dp = Math.max(0.6, (o.type === 'box' ? (o.depth || 1) : (o.thickness || 0.08)) * k);
    out.push(`<g transform="translate(${X(p.x)} ${Y(p.z)}) rotate(${(-yaw * 180) / Math.PI})"><rect x="${-w / 2}" y="${-dp / 2}" width="${w}" height="${dp}" class="${o.type === 'box' ? 'deco' : 'wall'}"/></g>`);
    out.push(`<text x="${X(p.x)}" y="${Y(p.z) + (o.type === 'box' ? 1 : -1.6)}" class="lbl c">${esc(o.name || '')}</text>`);
  });
  // rigging
  d.rigs.forEach((r) => {
    const L = (r.o.length || 0) * k, s = Math.max(0.8, r.size * k);
    out.push(`<g transform="translate(${X(r.p.x)} ${Y(r.p.z)}) rotate(${(-r.yaw * 180) / Math.PI})">${r.o.type === 'truss'
      ? `<rect x="${-L / 2}" y="${-s / 2}" width="${L}" height="${s}" class="truss"/><path d="${Array.from({ length: Math.max(1, Math.round((r.o.length || 1) / 0.5)) }, (_, i) => { const a = -L / 2 + (i * L) / Math.max(1, Math.round((r.o.length || 1) / 0.5)); const b = a + L / Math.max(1, Math.round((r.o.length || 1) / 0.5)); return `M${a} ${-s / 2} L${b} ${s / 2}`; }).join(' ')}" class="lace"/>`
      : `<line x1="${-L / 2}" y1="0" x2="${L / 2}" y2="0" class="pipe"/>`}</g>`);
    out.push(`<text x="${X(r.p.x) + (L / 2) * Math.cos(r.yaw) + 1.5}" y="${Y(r.p.z) + 1}" class="lbl b">${esc(r.o.name || '')}</text>`);
    out.push(`<text x="${X(r.p.x) + (L / 2) * Math.cos(r.yaw) + 1.5}" y="${Y(r.p.z) + 3.6}" class="lbl s">↑ ${mm(r.bottom)} m</text>`);
  });
  // fixtures
  const sz = Math.min(5.2, Math.max(3, 0.45 * k));
  d.fx.forEach((f) => {
    const t = getType(f.typeId);
    const { p } = world(f);
    const x = X(p.x), y = Y(p.z);
    out.push(symbol(t?.kind, x, y, sz));
    out.push(`<text x="${x}" y="${y - sz / 2 - 0.8}" class="fid">${esc(f.fid ?? '')}</text>`);
    if (f.universe && f.address) out.push(`<text x="${x}" y="${y + sz / 2 + 2.2}" class="adr">${f.universe}.${f.address}</text>`);
  });
  // zaal-pijl en schaal
  out.push(`<text x="${W / 2}" y="${H - 1.5}" class="lbl c s">ZAAL ↓</text>`);
  const bar = k * (scale <= 100 ? 1 : 5);
  out.push(`<g transform="translate(4 ${H - 5})"><rect x="0" y="0" width="${bar}" height="1.4" class="bar"/><text x="${bar + 1.5}" y="1.4" class="lbl s">${scale <= 100 ? '1 m' : '5 m'} · schaal 1:${scale}</text></g>`);
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="plot">${out.join('')}</svg>`, scale };
}

// ---------- totaalplot: alleen trussen, lampen en de belangrijkste maten ----------
function simplePlotSvg(d, W, H) {
  const pts = [];
  d.rigs.forEach((r) => { const L = r.o.length || 0; pts.push([r.p.x - L / 2, r.p.z], [r.p.x + L / 2, r.p.z]); });
  d.fx.forEach((f) => { const { p } = world(f); pts.push([p.x, p.z]); });
  d.stages.forEach((s) => { const x = s.position?.[0] || 0, z = s.position?.[2] || 0; pts.push([x - s.width / 2, z - s.depth / 2], [x + s.width / 2, z + s.depth / 2]); });
  if (!pts.length) pts.push([0, 0]);
  const x0 = Math.min(...pts.map((q) => q[0])) - 2.2, x1 = Math.max(...pts.map((q) => q[0])) + 3.2;
  const z0 = Math.min(...pts.map((q) => q[1])) - 1, z1 = Math.max(...pts.map((q) => q[1])) + 1.2;
  const need = Math.max((x1 - x0) / W, (z1 - z0) / H) * 1000;
  const scale = [25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500].find((s) => s >= need) || Math.ceil(need / 100) * 100;
  const k = 1000 / scale;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const X = (x) => W / 2 + (x - cx) * k, Y = (z) => H / 2 + (z - cz) * k;
  const out = [];
  // toneelrand dun, voorrand als stippellijn met label
  d.stages.forEach((s) => {
    const x = s.position?.[0] || 0, z = s.position?.[2] || 0;
    out.push(`<rect x="${X(x - s.width / 2)}" y="${Y(z - s.depth / 2)}" width="${s.width * k}" height="${s.depth * k}" class="stage-s"/>`);
  });
  const front = d.stageFront;
  if (front != null) out.push(`<line x1="${X(x0 + 1.6)}" y1="${Y(front)}" x2="${X(x1 - 2.4)}" y2="${Y(front)}" class="front"/><text x="${X(x1 - 2.4) + 1}" y="${Y(front) + 0.8}" class="lbl s">voorrand toneel</text>`);
  // maatketen links: afstanden tussen de trussen (van voor naar achter)
  const rz = [...d.rigs].sort((a, b) => b.p.z - a.p.z);
  const chainX = X(x0 + 1.2);
  const stops = rz.map((r) => r.p.z);
  if (front != null) stops.push(front);
  const uniq = [...new Set(stops.map((z) => +z.toFixed(3)))].sort((a, b) => b - a);
  if (uniq.length > 1) {
    out.push(`<line x1="${chainX}" y1="${Y(uniq[0])}" x2="${chainX}" y2="${Y(uniq[uniq.length - 1])}" class="dim"/>`);
    uniq.forEach((z) => out.push(`<line x1="${chainX - 1.2}" y1="${Y(z)}" x2="${chainX + 1.2}" y2="${Y(z)}" class="dim"/>`));
    for (let i = 0; i < uniq.length - 1; i++) {
      const m = (Y(uniq[i]) + Y(uniq[i + 1])) / 2;
      out.push(`<text x="${chainX - 1.6}" y="${m + 0.9}" class="dimt r">${mm(uniq[i] - uniq[i + 1])}</text>`);
    }
  }
  // trussen: omtrek, naam, lengte en hoogte
  rz.forEach((r) => {
    const L = (r.o.length || 0) * k, sz = Math.max(1, r.size * k);
    out.push(`<g transform="translate(${X(r.p.x)} ${Y(r.p.z)}) rotate(${(-r.yaw * 180) / Math.PI})">${r.o.type === 'truss' ? `<rect x="${-L / 2}" y="${-sz / 2}" width="${L}" height="${sz}" class="truss-s"/>` : `<line x1="${-L / 2}" y1="0" x2="${L / 2}" y2="0" class="pipe"/>`}</g>`);
    const xr = X(r.p.x) + (L / 2) * Math.cos(r.yaw) + 1.8;
    out.push(`<text x="${xr}" y="${Y(r.p.z) - 0.2}" class="lbl b">${esc(r.o.name || '')}</text>`);
    out.push(`<text x="${xr}" y="${Y(r.p.z) + 2.5}" class="lbl s">${mm(r.o.length)} m · onderkant ${mm(r.bottom)} m</text>`);
  });
  // lampen: symbool + nummer
  const sz = Math.min(5, Math.max(3, 0.42 * k));
  d.fx.forEach((f) => {
    const t = getType(f.typeId);
    const { p } = world(f);
    out.push(symbol(t?.kind, X(p.x), Y(p.z), sz));
    out.push(`<text x="${X(p.x)}" y="${Y(p.z) - sz / 2 - 0.8}" class="fid">${esc(f.fid ?? '')}</text>`);
  });
  out.push(`<text x="${W / 2}" y="${H - 1.5}" class="lbl c s">ZAAL ↓ · schaal 1:${scale}</text>`);
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="plot">${out.join('')}</svg>`, scale };
}

// ---------- vooraanzicht per truss ----------
function trussSvg(r, W = 274, H = 72) {
  const L = r.o.length || 1;
  const k = Math.min((W - 20) / L, 40);
  const x0 = (W - L * k) / 2;
  const ty = 18;
  const out = [];
  out.push(`<rect x="${x0}" y="${ty}" width="${L * k}" height="${Math.max(1.6, r.size * k)}" class="truss"/>`);
  const n = Math.max(1, Math.round(L / 0.5));
  out.push(`<path d="${Array.from({ length: n }, (_, i) => `M${x0 + (i * L * k) / n} ${ty} L${x0 + ((i + 1) * L * k) / n} ${ty + Math.max(1.6, r.size * k)}`).join(' ')}" class="lace"/>`);
  // maatlijn bovenaan: posities vanaf links
  const xs = r.fx.map((f) => (f.position?.[0] || 0) + L / 2);
  out.push(`<line x1="${x0}" y1="8" x2="${x0 + L * k}" y2="8" class="dim"/>`);
  out.push(`<line x1="${x0}" y1="5" x2="${x0}" y2="11" class="dim"/><line x1="${x0 + L * k}" y1="5" x2="${x0 + L * k}" y2="11" class="dim"/>`);
  out.push(`<text x="${x0 - 1.5}" y="9.2" class="lbl r s">0</text><text x="${x0 + L * k + 1.5}" y="9.2" class="lbl s">${mm(L)} m</text>`);
  const sy = ty + Math.max(1.6, r.size * k) + 8;
  r.fx.forEach((f, i) => {
    const t = getType(f.typeId);
    const x = x0 + xs[i] * k;
    out.push(`<line x1="${x}" y1="6.5" x2="${x}" y2="9.5" class="dim"/>`);
    out.push(`<text x="${x}" y="5" class="dimt">${mm(xs[i])}</text>`);
    out.push(`<line x1="${x}" y1="${ty + Math.max(1.6, r.size * k)}" x2="${x}" y2="${sy - 3}" class="hang"/>`);
    out.push(symbol(t?.kind, x, sy, 5));
    out.push(`<text x="${x}" y="${sy + 6.5}" class="fid">${esc(f.fid ?? '')}</text>`);
    out.push(`<text x="${x}" y="${sy + 9.6}" class="adr">${f.universe && f.address ? `${f.universe}.${f.address}` : ''}</text>`);
    out.push(`<text x="${x}" y="${sy + 12.6}" class="adr">${esc(model(t).slice(0, 18))}</text>`);
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm" class="elev">${out.join('')}</svg>`;
}

// ---------- HTML ----------
const CSS = `
@page { size: A4 __ORIENT__; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt/1.35 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #111; background: #fff; }
.page { page-break-after: always; break-after: page; }
.page:last-child { page-break-after: auto; break-after: auto; }
.hd { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1.2pt solid #111; padding-bottom: 2mm; margin-bottom: 4mm; }
.hd h1 { font-size: 15pt; margin: 0; } .hd h2 { font-size: 12.5pt; margin: 0; } .hd .m { color: #555; font-size: 8.5pt; text-align: right; }
.cover h1 { font-size: 26pt; margin: 30mm 0 2mm; } .cover .sub { font-size: 12pt; color: #444; margin-bottom: 12mm; }
.kpi { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; margin-bottom: 8mm; }
.kpi div { border: 0.8pt solid #222; border-radius: 2mm; padding: 3mm; } .kpi b { display: block; font-size: 15pt; } .kpi span { color: #555; font-size: 8pt; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
th { text-align: left; border-bottom: 1pt solid #111; padding: 1.2mm 1.5mm; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3pt; }
td { border-bottom: 0.4pt solid #bbb; padding: 1.1mm 1.5mm; vertical-align: top; }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
tr { break-inside: avoid; }
h3 { font-size: 10.5pt; margin: 6mm 0 2mm; }
.legend { display: flex; flex-wrap: wrap; gap: 2mm 6mm; margin-top: 3mm; font-size: 8pt; }
.legend span { display: inline-flex; align-items: center; gap: 1.5mm; }
.write { border-bottom: 0.4pt solid #888; min-width: 22mm; display: inline-block; height: 4mm; }
svg text { font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; }
.grid { stroke: #e4e4e4; stroke-width: .15; } .grid.axis { stroke: #b0b0b0; stroke-dasharray: 1 1; }
.stage { fill: #f3f3f3; stroke: #111; stroke-width: .35; }
.wall { fill: #555; stroke: #111; stroke-width: .2; } .deco { fill: none; stroke: #666; stroke-width: .25; stroke-dasharray: 1 .6; }
.truss { fill: #fff; stroke: #111; stroke-width: .3; } .lace { stroke: #111; stroke-width: .15; fill: none; } .pipe { stroke: #111; stroke-width: .7; }
.sy { fill: #fff; stroke: #111; stroke-width: .3; } .syf { fill: #111; stroke: none; } .syt { text-anchor: middle; font-weight: 700; fill: #111; }
.fid { font-size: 2.4px; font-weight: 700; text-anchor: middle; fill: #111; }
.adr { font-size: 1.9px; text-anchor: middle; fill: #444; }
.lbl { font-size: 2.3px; fill: #111; } .lbl.c { text-anchor: middle; } .lbl.r { text-anchor: end; } .lbl.b { font-weight: 700; } .lbl.s { font-size: 1.9px; fill: #444; }
.bar { fill: #111; } .dim { stroke: #111; stroke-width: .2; } .dimt { font-size: 1.9px; text-anchor: middle; fill: #111; } .hang { stroke: #999; stroke-width: .2; stroke-dasharray: .6 .5; }
.plot, .elev { display: block; }
.stage-s { fill: none; stroke: #999; stroke-width: .2; } .front { stroke: #111; stroke-width: .25; stroke-dasharray: 1.2 .8; } .truss-s { fill: #fff; stroke: #111; stroke-width: .35; }
.foot { position: fixed; bottom: 0; left: 0; right: 0; font-size: 7pt; color: #777; }
`;

export function buildPrintHtml({ only = null, orient = 'landscape' } = {}) {
  const land = orient === 'landscape';
  const PW = land ? 274 : 188;           // tekenbreedte (mm)
  const PH = land ? 150 : 236;           // tekenhoogte plot (mm)
  const want = (k) => !only || only.includes(k);
  const d = collect();
  const tv = state.doc.tour && state.doc.tour.active !== 'master' ? state.doc.tour.versions.find((v) => v.id === state.doc.tour.active) : null;
  const name = `${state.doc.name || 'Ontwerp'}${tv ? ` – ${tv.name}${tv.city ? `, ${tv.city}` : ''}` : ''}`;
  const date = new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
  const head = (title, sub = '') => `<div class="hd"><h2>${esc(title)}</h2><div class="m">${esc(name)} · ${esc(date)}${sub ? `<br>${esc(sub)}` : ''}</div></div>`;
  const pages = [];
  const amps = d.power / 230;

  // 1. voorblad
  const typesSorted = [...d.types.values()].sort((a, b) => b.n - a.n);
  if (want('cover')) pages.push(`<section class="page cover">
    <h1>${esc(name)}</h1><div class="sub">Bouwschema · ${esc(date)}</div>
    <div class="kpi">
      <div><b>${d.fx.length}</b><span>fixtures</span></div>
      <div><b>${d.rigs.length}</b><span>trussen / trekstangen</span></div>
      <div><b>${Math.round(d.weight + d.rigWeight)} kg</b><span>gewicht (fixtures ${Math.round(d.weight)} kg + truss ±${Math.round(d.rigWeight)} kg)</span></div>
      <div><b>${(d.power / 1000).toFixed(1).replace('.', ',')} kW</b><span>vermogen · ±${Math.ceil(amps)} A bij 230 V</span></div>
    </div>
    <h3>Lampen in deze show</h3>
    <table><thead><tr><th class="n">Aantal</th><th>Lamp</th><th>Mode</th><th class="n">Kan.</th><th class="n">Gewicht</th><th class="n">Vermogen</th></tr></thead><tbody>
    ${typesSorted.map(({ t, n }) => `<tr><td class="n">${n}×</td><td><b>${esc(fullName(t))}</b> <span style="color:#666">${esc(KINDS[t?.kind] || '')}</span></td><td>${esc(modeOf(t))}</td><td class="n">${t?.channels?.length || ''}</td><td class="n">${t?.physical?.weight ? `${mm(t.physical.weight * n)} kg` : '—'}</td><td class="n">${t?.physical?.power || t?.power ? `${Math.round((t.physical?.power || t.power) * n)} W` : '—'}</td></tr>`).join('')}
    </tbody></table>
    <h3>Inhoud</h3>
    <table><tbody>${want('simple') ? '<tr><td>Totaalplot (trussen, lampen, maten)</td></tr>' : ''}${want('plot') ? '<tr><td>Plot (bovenaanzicht, uitgebreid)</td></tr>' : ''}${want('truss') ? d.rigs.filter((r) => r.fx.length).map((r) => `<tr><td>Vooraanzicht ${esc(r.o.name || '')}</td></tr>`).join('') : ''}${want('maten') ? '<tr><td>Maten</td></tr>' : ''}${want('fixtures') ? '<tr><td>Fixturelijst</td></tr>' : ''}${want('patch') ? '<tr><td>Patch per universe</td></tr>' : ''}</tbody></table>
  </section>`);

  // 2. plot
  const plot = plotSvg(d, PW, PH);
  const legendKinds = [...new Set(d.fx.map((f) => getType(f.typeId)?.kind))];
  const legendHtml = `<div class="legend">${legendKinds.map((k) => `<span><svg viewBox="0 0 8 8" width="5mm" height="5mm">${symbol(k, 4, 4, 5.5)}</svg>${esc(KINDS[k] || k)}</span>`).join('')}</div>`;
  if (want('simple')) { const sp = simplePlotSvg(d, PW, PH); pages.push(`<section class="page">${head('Totaalplot – trussen en lampen', `schaal 1:${sp.scale} op A4 · maten in meters`)}${sp.svg}${legendHtml}</section>`); }
  if (want('plot')) pages.push(`<section class="page">${head('Plot – bovenaanzicht', `schaal 1:${plot.scale} op A4`)}
    ${plot.svg}
    <div class="legend">${legendKinds.map((k) => `<span><svg viewBox="0 0 8 8" width="5mm" height="5mm">${symbol(k, 4, 4, 5.5)}</svg>${esc(KINDS[k] || k)}</span>`).join('')}<span>· nummer boven, universe.adres onder · ↑ = hoogte onderkant truss vanaf vloer</span></div>
  </section>`);

  // 3. per truss
  if (want('truss')) d.rigs.filter((r) => r.fx.length).forEach((r) => {
    const above = d.stages.length ? r.bottom - d.stageTop : null;
    const fromFront = d.stageFront != null ? d.stageFront - r.p.z : null;
    const w = r.fx.reduce((a, f) => a + (getType(f.typeId)?.physical?.weight || 0), 0);
    pages.push(`<section class="page">${head(`${r.o.name || 'Truss'} – vooraanzicht`, 'gezien vanuit de zaal · maten vanaf links')}
      <div style="display:flex;gap:8mm;font-size:9pt;margin-bottom:2mm">
        <span>Lengte <b>${mm(r.o.length)} m</b></span><span>Onderkant <b>${mm(r.bottom)} m</b> vanaf vloer</span>
        ${above != null ? `<span>Boven toneel <b>${mm(above)} m</b></span>` : ''}${fromFront != null ? `<span>${fromFront >= 0 ? `${mm(fromFront)} m achter` : `${mm(-fromFront)} m vóór`} voorrand</span>` : ''}
        <span>${r.fx.length} fixtures${w ? ` · ${Math.round(w)} kg` : ""}</span><span>Gemeten: ${r.o.measured ? `<b>${esc(r.o.measured)}</b>` : '<span class="write"></span>'}</span>
      </div>
      ${trussSvg(r, PW, land ? 72 : 80)}
      <table><thead><tr><th class="n">Nr</th><th>Lamp</th><th>Mode</th><th class="n">Adres</th><th class="n">Vanaf links</th><th class="n">Gewicht</th><th>Opmerking</th></tr></thead><tbody>
      ${r.fx.map((f) => { const t = getType(f.typeId); return `<tr><td class="n"><b>${esc(f.fid ?? '')}</b></td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td><td class="n">${f.universe && f.address ? `${f.universe}.${f.address}` : '—'}</td><td class="n">${mm((f.position?.[0] || 0) + (r.o.length || 0) / 2)} m</td><td class="n">${t?.physical?.weight ? `${mm(t.physical.weight)} kg` : '—'}</td><td>${esc(f.measured || f.note || '')}</td></tr>`; }).join('')}
      </tbody></table>
    </section>`);
  });

  // 4. maten
  const others = d.objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type));
  if (want('maten')) pages.push(`<section class="page">${head('Maten')}
    ${d.stages.length ? `<h3>Toneel</h3><table><thead><tr><th>Naam</th><th class="n">Breedte</th><th class="n">Diepte</th><th class="n">Hoogte vloer</th><th>Gemeten</th></tr></thead><tbody>${d.stages.map((s) => `<tr><td>${esc(s.name || 'Toneel')}</td><td class="n">${mm(s.width)} m</td><td class="n">${mm(s.depth)} m</td><td class="n">${mm((s.position?.[1] || 0) + (s.height || 0))} m</td><td>${s.measured ? esc(s.measured) : '<span class="write"></span>'}</td></tr>`).join('')}</tbody></table>` : ''}
    <h3>Rigging (van zaal naar achter)</h3>
    <table><thead><tr><th>Naam</th><th class="n">Lengte</th><th class="n">Onderkant</th><th class="n">Boven toneel</th><th class="n">Vanaf voorrand</th><th class="n">Tot volgende</th><th class="n">Fixtures</th><th>Gemeten</th></tr></thead><tbody>
    ${d.rigs.map((r, i) => { const nx = d.rigs[i + 1]; const ff = d.stageFront != null ? d.stageFront - r.p.z : null; return `<tr><td><b>${esc(r.o.name || '')}</b></td><td class="n">${mm(r.o.length)} m</td><td class="n">${mm(r.bottom)} m</td><td class="n">${d.stages.length ? `${mm(r.bottom - d.stageTop)} m` : '—'}</td><td class="n">${ff != null ? `${mm(ff)} m` : '—'}</td><td class="n">${nx ? `${mm(r.p.z - nx.p.z)} m` : '—'}</td><td class="n">${r.fx.length}</td><td>${r.o.measured ? esc(r.o.measured) : '<span class="write"></span>'}</td></tr>`; }).join('')}
    </tbody></table>
    ${others.length ? `<h3>Decor, wanden en schermen</h3><table><thead><tr><th>Naam</th><th class="n">Breedte</th><th class="n">Hoogte</th><th class="n">Diepte</th><th class="n">Staat op</th><th>Gemeten</th></tr></thead><tbody>${others.map((o) => `<tr><td>${esc(o.name || o.type)}</td><td class="n">${mm(o.width)} m</td><td class="n">${mm(o.height)} m</td><td class="n">${o.depth ? `${mm(o.depth)} m` : '—'}</td><td class="n">${mm(o.position?.[1])} m</td><td>${o.measured ? esc(o.measured) : '<span class="write"></span>'}</td></tr>`).join('')}</tbody></table>` : ''}
    ${(state.doc.notes || []).length ? `<h3>Eigen maten en notities</h3><table><tbody>${state.doc.notes.map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(x.value)}</td></tr>`).join('')}</tbody></table>` : ''}
  </section>`);

  // 5. fixturelijst
  if (want('fixtures')) pages.push(`<section class="page">${head('Fixturelijst', `${d.fx.length} fixtures`)}
    <table><thead><tr><th class="n">Nr</th><th>Lamp</th><th>Mode</th><th class="n">Kan.</th><th class="n">Adres</th><th>Hangt aan</th><th class="n">Positie</th><th class="n">Gewicht</th><th class="n">W</th></tr></thead><tbody>
    ${d.fx.map((f) => { const t = getType(f.typeId); const r = rigOf(f); return `<tr><td class="n"><b>${esc(f.fid ?? '')}</b></td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td><td class="n">${footprint(f)}</td><td class="n">${f.universe && f.address ? `${f.universe}.${f.address}` : '—'}</td><td>${esc(r?.name || (r ? r.type : 'vloer'))}</td><td class="n">${r ? `${mm((f.position?.[0] || 0) + (r.length || 0) / 2)} m` : '—'}</td><td class="n">${t?.physical?.weight ? mm(t.physical.weight) : '—'}</td><td class="n">${t?.physical?.power || t?.power || '—'}</td></tr>`; }).join('')}
    </tbody></table>
  </section>`);

  // 6. patch per universe
  const unis = [...new Set(d.fx.filter((f) => f.universe && f.address).map((f) => f.universe))].sort((a, b) => a - b);
  if (want('patch')) pages.push(`<section class="page">${head('Patch per universe')}
    ${unis.map((u) => { const list = d.fx.filter((f) => f.universe === u && f.address).sort((a, b) => a.address - b.address); const used = list.reduce((a, f) => a + footprint(f), 0); return `<h3>Universe ${u} <span style="font-weight:400;color:#666">· ${used}/512 kanalen</span></h3><table><thead><tr><th class="n">Adres</th><th class="n">t/m</th><th class="n">Nr</th><th>Lamp</th><th>Mode</th></tr></thead><tbody>${list.map((f) => { const t = getType(f.typeId); return `<tr><td class="n"><b>${f.address}</b></td><td class="n">${f.address + footprint(f) - 1}</td><td class="n">${esc(f.fid ?? '')}</td><td>${esc(fullName(t))}</td><td>${esc(modeOf(t))}</td></tr>`; }).join('')}</tbody></table>`; }).join('') || '<p>Nog niets gepatcht.</p>'}
  </section>`);

  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>${esc(name)} – bouwschema</title><style>${CSS.replace('__ORIENT__', land ? 'landscape' : 'portrait')}</style></head><body>${pages.join('\n')}</body></html>`;
}

export const SECTIONS = [
  ['cover', 'Voorblad met totalen'],
  ['simple', 'Totaalplot (alleen trussen, lampen en maten)'],
  ['plot', 'Plot uitgebreid (met decor, adressen, raster)'],
  ['truss', 'Vooraanzicht per truss'],
  ['maten', 'Maten'],
  ['fixtures', 'Fixturelijst'],
  ['patch', 'Patch per universe'],
];

// Keuzevenster: staand/liggend + welke pagina's. preset = vooraf aangevinkte onderdelen.
export async function printPlan({ only = null } = {}) {
  const { h, modal } = await import('../ui/dom.js');
  const { getPrefs, setPref } = await import('../core/prefs.js');
  const saved = getPrefs().print || {};
  let orient = saved.orient || 'landscape';
  const pick = new Set(only || saved.sections || SECTIONS.map((x) => x[0]));
  const segBtn = (k, t) => h('button', { class: `tb ${orient === k ? 'on' : ''}`, onclick: (e) => { orient = k; e.currentTarget.parentNode.querySelectorAll('.tb').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } }, t);
  modal({
    title: 'Bouwschema afdrukken (PDF, A4)',
    body: h('div', { class: 'print-form' },
      h('div', { class: 'row' }, h('label', {}, 'Papier'), h('div', { class: 'seg' }, segBtn('portrait', 'Staand'), segBtn('landscape', 'Liggend'))),
      h('div', { class: 'print-secs' }, ...SECTIONS.map(([k, t]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pick.has(k), onchange: (e) => (e.target.checked ? pick.add(k) : pick.delete(k)) }), t)))),
    actions: [{ label: 'Annuleren' }, { label: 'PDF maken', primary: true, onClick: () => {
      const sections = SECTIONS.map((x) => x[0]).filter((k) => pick.has(k));
      if (!only) setPref('print', { orient, sections }); else setPref('print', { ...saved, orient });
      makePdf({ only: sections, orient });
    } }],
  });
}

async function makePdf({ only, orient }) {
  const html = buildPrintHtml({ only, orient });
  const tv2 = state.doc.tour && state.doc.tour.active !== 'master' ? state.doc.tour.versions.find((v) => v.id === state.doc.tour.active) : null;
  const name = `${state.doc.name || 'Ontwerp'}${tv2 ? ` - ${tv2.name}` : ''} - bouwschema.pdf`;
  if (window.rigview?.printPdf) return window.rigview.printPdf({ html, defaultName: name });
  // browser: printvenster
  const w = window.open('', '_blank');
  if (!w) return null;
  w.document.write(html); w.document.close();
  setTimeout(() => w.print(), 400);
  return true;
}
