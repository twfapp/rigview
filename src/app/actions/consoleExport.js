// RigView – patch overzetten naar de lichttafel, zodat je hem niet twee keer hoeft in te voeren.
//  • ChamSys MagicQ: een CSV die MagicQ inleest via Patch → View Chans → Import Heads
//    (kolommen volgens de MagicQ-handleiding: Head No, Head Name, Manufacturer, Head Type, Universe,
//    DMX Address, X/Y/Z in meters).
//  • Hog 4: Hog heeft geen gedocumenteerd importformaat voor een patch van buiten. Daarom: een lijst met
//    wat je moet toevoegen (Fixture → Add Fixtures) en de patchcommando's die je zo kunt intikken,
//    bv. "101 Thru 112 @ 1/1/1 Enter" (bereiken met opvolgende adressen in één regel).
import * as THREE from 'three';
import { ctx } from '../context.js';
import { state, fixtures, getType, footprint } from '../../core/store.js';
import { exportText } from '../../io/files.js';
import { h, modal, toast, numInput } from '../../ui/dom.js';

const modelOf = (t) => String(t.name || '').split(' · ')[0];
const modeOf = (t) => (String(t.name || '').split(' · ')[1] || t.catalog?.mode || `${t.channels.length} ch`);
const ascii = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[–—]/g, '-').replace(/[^A-Za-z0-9+_.-]/g, '');
const isDimmer = (t) => t.channels.length === 1 && t.channels[0].attr === 'intensity';
const manOf = (t) => (!t.manufacturer || t.manufacturer === 'Generiek' ? 'Generic' : t.manufacturer);
const headType = (t) => (isDimmer(t) ? 'Generic_Dimmer' : `${ascii(manOf(t).replace(/\s+/g, ' '))}_${ascii(modelOf(t))}`);
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function worldPos(o) {
  const v = ctx.viewport?.views?.get(o.id);
  if (v?.root) { const w = new THREE.Vector3(); v.root.getWorldPosition(w); return w; }
  return new THREE.Vector3(...o.position);
}

const patched = () => fixtures().filter((f) => f.universe && f.address).sort((a, b) => (a.fid || 0) - (b.fid || 0));

// ---------- ChamSys MagicQ ----------
export function magicqCsv() {
  const rows = [['Head No', 'Head Name', 'Manufacturer', 'Head Type', 'Mode', 'Num Channels', 'Universe', 'DMX Address', 'X', 'Y', 'Z', 'RotX', 'RotY', 'RotZ']];
  for (const f of patched()) {
    const t = getType(f.typeId);
    const p = worldPos(f);
    const rot = f.rotation || [0, 0, 0];
    rows.push([
      f.fid ?? '', f.name || modelOf(t), manOf(t), headType(t), modeOf(t), footprint(f),
      f.universe, f.address,
      // MagicQ: meters, X = links/rechts, Y = diepte (naar achter = +), Z = hoogte
      p.x.toFixed(3), (-p.z).toFixed(3), p.y.toFixed(3),
      (+rot[0] || 0).toFixed(1), (+rot[2] || 0).toFixed(1), (-(+rot[1] || 0)).toFixed(1),
    ]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export async function exportMagicQ() {
  if (!patched().length) return toast('Er zijn nog geen gepatchte fixtures');
  const r = await exportText(`${state.doc.name || 'Ontwerp'} - MagicQ heads.csv`, magicqCsv(), [{ name: 'CSV', extensions: ['csv'] }]);
  if (!r) return;
  modal({
    title: 'Patch staat klaar voor MagicQ',
    body: h('div', {},
      h('ol', { class: 'hint', style: { paddingLeft: '18px', lineHeight: 1.6 } },
        h('li', {}, 'Zet het CSV-bestand op een USB-stick, of in de map “show” van MagicQ op je pc/Mac.'),
        h('li', {}, 'In MagicQ: Patch → View Chans → IMPORT HEADS en kies het bestand.'),
        h('li', {}, 'MagicQ zoekt de lamp op naam (Head Type, bv. “Robe_Robin600ESpot”). Vindt hij hem niet, kies dan zelf de juiste head en gebruik daarna Morph.'),
        h('li', {}, 'Head-nummers, universes, adressen en de posities voor MagicVis worden meteen overgenomen.')),
      h('p', { class: 'hint' }, 'Tip: controleer na het importeren in Patch of het aantal kanalen per lamp gelijk is aan RigView.')),
    actions: [{ label: 'Oké', primary: true }],
  });
}

// ---------- Hog 4 ----------
// Groepen: zelfde type, opvolgende fixturenummers, zelfde universe, aansluitende adressen
export function hogGroups() {
  const list = patched();
  const groups = [];
  for (const f of list) {
    const g = groups[groups.length - 1];
    const fp = footprint(f);
    if (g && g.typeId === f.typeId && g.universe === f.universe && f.fid === g.last.fid + 1 && f.address === g.last.address + g.fp) {
      g.items.push(f); g.last = f;
    } else groups.push({ typeId: f.typeId, universe: f.universe, fp, items: [f], last: f });
  }
  return groups;
}

export function hogText(dp = 1) {
  const groups = hogGroups();
  const byType = new Map();
  for (const f of patched()) {
    const t = getType(f.typeId);
    const k = f.typeId;
    if (!byType.has(k)) byType.set(k, { t, fids: [] });
    byType.get(k).fids.push(f.fid);
  }
  const lines = [`RigView → Hog 4 · ${state.doc.name || 'Ontwerp'}`, '', '1) TOEVOEGEN (Fixture → Add Fixtures)', ''];
  for (const { t, fids } of byType.values()) {
    const what = isDimmer(t) ? `Generic Dimmer (${modelOf(t)})` : `${manOf(t)} ${modelOf(t)} — mode: ${modeOf(t)}`;
    lines.push(`   ${String(fids.length).padStart(3)} × ${what} (${t.channels.length} kanalen) — nummers ${rangeText(fids)}`);
  }
  lines.push('', `2) PATCHEN (intikken, DP ${dp})`, '');
  for (const g of groups) {
    const a = g.items[0].fid, b = g.last.fid;
    const t = getType(g.typeId);
    lines.push(`   ${a}${b !== a ? ` Thru ${b}` : ''} @ ${dp}/${g.universe}/${g.items[0].address} Enter      ← ${modelOf(t)}`);
  }
  return lines.join('\n') + '\n';
}

function rangeText(nums) {
  const s = [...nums].filter((n) => n != null).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}–${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join(', ');
}

// Overzichtelijk venster: stap 1 = wat toevoegen, stap 2 = regels intikken (afvinken per regel)
export function hogDialog() {
  if (!patched().length) return toast('Er zijn nog geen gepatchte fixtures');
  let dp = 1;
  const done = new Set();
  const body = h('div', { class: 'hogx' });
  const types = () => {
    const byType = new Map();
    for (const f of patched()) {
      if (!byType.has(f.typeId)) byType.set(f.typeId, { t: getType(f.typeId), fids: [] });
      byType.get(f.typeId).fids.push(f.fid);
    }
    return [...byType.values()];
  };
  const draw = () => {
    const groups = hogGroups();
    body.replaceChildren(
      h('div', { class: 'hogx-top' },
        h('div', { class: 'hint' }, 'Zet de lampen eerst op de Hog met dezelfde nummers en mode, en tik daarna de regels in. Klik op een regel als hij erin staat.'),
        h('label', { class: 'hogx-dp' }, 'DP', numInput({ value: dp, decimals: 0, step: 1, min: 1, onChange: (v) => { dp = Math.max(1, Math.round(v)); draw(); } }))),
      h('h5', {}, h('span', { class: 'step' }, '1'), 'Toevoegen op de Hog', h('small', {}, 'Fixture → Add Fixtures')),
      h('table', { class: 'hogx-t' },
        h('thead', {}, h('tr', {}, ...['Aantal', 'Lamp', 'Mode', 'Kan.', 'Nummers'].map((x) => h('th', {}, x)))),
        h('tbody', {}, ...types().map(({ t, fids }) => h('tr', {},
          h('td', { class: 'n' }, `${fids.length}×`),
          h('td', {}, h('b', {}, isDimmer(t) ? 'Generic Dimmer' : `${manOf(t)} ${modelOf(t)}`)),
          h('td', {}, isDimmer(t) ? '—' : modeOf(t)),
          h('td', { class: 'n' }, t.channels.length),
          h('td', { class: 'mono' }, rangeText(fids)))))),
      h('h5', {}, h('span', { class: 'step' }, '2'), 'Patchen', h('small', {}, `${done.size} / ${groups.length} klaar`)),
      h('table', { class: 'hogx-t patch' },
        h('thead', {}, h('tr', {}, ...['', 'Intikken op de Hog', 'Lamp', 'Universe . adres'].map((x) => h('th', {}, x)))),
        h('tbody', {}, ...groups.map((g, i) => {
          const a = g.items[0].fid, b = g.last.fid;
          const cmd = `${a}${b !== a ? ` Thru ${b}` : ''} @ ${dp}/${g.universe}/${g.items[0].address} Enter`;
          const end = g.last.address + g.fp - 1;
          const tr = h('tr', { class: done.has(i) ? 'done' : '', onclick: () => { done.has(i) ? done.delete(i) : done.add(i); draw(); } },
            h('td', { class: 'ck' }, done.has(i) ? '✓' : ''),
            h('td', { class: 'cmd' }, cmd),
            h('td', {}, `${modelOf(getType(g.typeId))}${g.items.length > 1 ? ` (${g.items.length}×)` : ''}`),
            h('td', { class: 'mono' }, `${g.universe}.${g.items[0].address}${end !== g.items[0].address ? `–${end}` : ''}`));
          return tr;
        }))));
  };
  draw();
  modal({
    title: 'Patch naar de Hog 4',
    wide: true,
    body,
    actions: [
      { label: 'Kopiëren als tekst', onClick: () => { navigator.clipboard?.writeText(hogText(dp)).then(() => toast('Gekopieerd'), () => toast('Kopiëren lukte niet')); return false; } },
      { label: 'Opslaan als tekst…', onClick: () => { exportText(`${state.doc.name || 'Ontwerp'} - Hog patch.txt`, hogText(dp), [{ name: 'Tekst', extensions: ['txt'] }]); return false; } },
      { label: 'Sluiten', primary: true },
    ],
  });
}
