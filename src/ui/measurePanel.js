// RigView – Venster 'Maten': alle afmetingen van je ontwerp op één plek, zodat je ze bij een echte
// show bij de hand hebt. Toneel, trussen (lengte, hoogte onderkant, afstand tot voorrand),
// afstanden tussen trussen, fixtures per truss (vanaf links), decor — plus een kolom 'Gemeten' en
// eigen notities die je zelf bijhoudt (worden in het ontwerp opgeslagen). Exporteren als CSV.
import * as THREE from 'three';
import { h, clear, toast } from './dom.js';
import { state, on, getType, select, updateObject, commit, children, setDirty } from '../core/store.js';
import { ctx } from '../app/context.js';
import { exportText } from '../io/files.js';
import { registerPanel, renderPanel } from './docks.js';

const m2 = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(2).replace('.', ',')} m`);
const kg = (v) => `${Math.round(v)} kg`;

function worldPos(o) {
  const v = ctx.viewport?.views?.get(o.id);
  if (v?.root) { v.root.updateWorldMatrix(true, false); const w = new THREE.Vector3(); v.root.getWorldPosition(w); return w; }
  return new THREE.Vector3(...(o.position || [0, 0, 0]));
}

function collect() {
  const objs = state.doc.objects;
  const stages = objs.filter((o) => o.type === 'stage');
  const stage = stages[0] || null;
  const stageTop = stage ? (stage.position?.[1] || 0) + (stage.height || 0) : 0;
  const stageFront = stage ? (stage.position?.[2] || 0) + (stage.depth || 0) / 2 : null;
  const rigs = objs.filter((o) => o.type === 'truss' || o.type === 'pipe').map((o) => {
    const p = worldPos(o);
    const size = o.type === 'truss' ? (o.size || 0.29) : (o.diameter || 0.048);
    const bottom = p.y - size / 2;
    const fx = children(o.id).filter((c) => c.type === 'fixture');
    let weight = 0;
    fx.forEach((f) => { weight += getType(f.typeId)?.physical?.weight || 0; });
    const self = o.type === 'truss' ? (o.length || 0) * (o.style === 'tri' ? 4.5 : 6) : (o.length || 0) * 2.5;
    return { o, p, size, bottom, aboveStage: bottom - stageTop, fromFront: stageFront != null ? stageFront - p.z : null, fx, weight, self };
  }).sort((a, b) => b.p.z - a.p.z); // van voor (zaal) naar achter
  const other = objs.filter((o) => ['wall', 'screen', 'box'].includes(o.type));
  return { stages, stageTop, stageFront, rigs, other };
}

export function measureCsv() {
  const { stages, rigs, other } = collect();
  const rows = [['Soort', 'Naam', 'Lengte/breedte (m)', 'Diepte (m)', 'Hoogte (m)', 'Hoogte onderkant vanaf vloer (m)', 'Hoogte boven toneelvloer (m)', 'Afstand vanaf voorrand toneel (m)', 'X (m)', 'Fixtures', 'Gewicht fixtures (kg)', 'Gemeten', 'Notitie']];
  const n = (v) => (v == null || !Number.isFinite(v) ? '' : v.toFixed(2));
  stages.forEach((s) => rows.push(['Toneel', s.name || 'Toneel', n(s.width), n(s.depth), n(s.height), '', '', '', n(s.position?.[0]), '', '', s.measured || '', s.note || '']));
  rigs.forEach((r) => {
    rows.push([r.o.type === 'truss' ? 'Truss' : 'Trekstang', r.o.name || '', n(r.o.length), '', n(r.size), n(r.bottom), n(r.aboveStage), n(r.fromFront), n(r.p.x), r.fx.length, n(r.weight), r.o.measured || '', r.o.note || '']);
    r.fx.forEach((f) => rows.push(['  Fixture', `${f.fid ?? ''} ${f.name || getType(f.typeId)?.name || ''}`, '', '', '', '', '', '', n((f.position?.[0] || 0) + (r.o.length || 0) / 2) + ' vanaf links', '', '', f.measured || '', f.note || '']));
  });
  other.forEach((o) => rows.push([{ wall: 'Wand', screen: 'Scherm', box: 'Decor' }[o.type], o.name || '', n(o.width), n(o.depth ?? o.thickness), n(o.height), n(o.position?.[1]), '', '', n(o.position?.[0]), '', '', o.measured || '', o.note || '']));
  (state.doc.notes || []).forEach((x) => rows.push(['Notitie', x.label || '', '', '', '', '', '', '', '', '', '', x.value || '', '']));
  const cell = (v) => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

export function initMeasurePanel() {
  const open = new Set();
  const measuredInput = (o) => {
    const i = h('input', { class: 'inp meas-in', placeholder: 'gemeten…', value: o.measured || '' });
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); });
    i.addEventListener('change', () => { updateObject(o.id, { measured: i.value.trim() || undefined }, { label: 'Gemeten maat' }); });
    return i;
  };

  const render = (el) => {
    clear(el);
    el.classList.add('pane', 'meas');
    const { stages, stageTop, rigs, other } = collect();
    el.append(h('div', { class: 'toolbar' },
      h('span', { class: 'hint', style: { flex: '1 1 160px', whiteSpace: 'normal' } }, 'Alle maten uit je ontwerp. Vul bij “gemeten” in wat je op locatie echt meet.'),
      h('span', { style: { flex: 1 } }),
      h('div', { class: 'btns' },
        h('button', { class: 'btn sm primary', title: 'Maten + vooraanzicht per truss als PDF (A4)', onclick: () => import('../io/printPlan.js').then((m) => m.printPlan({ only: ['maten', 'truss'] })) }, 'Maten als PDF'),
        h('button', { class: 'btn sm', title: 'Het hele bouwschema: plot, trussen, maten, fixturelijst en patch (⌘P)', onclick: () => import('../io/printPlan.js').then((m) => m.printPlan()) }, 'Hele bouwschema'),
        h('button', { class: 'btn sm ghost', title: 'Tabel voor Excel/Numbers', onclick: async () => { if (await exportText(`${state.doc.name || 'Ontwerp'} - maten.csv`, measureCsv(), [{ name: 'CSV', extensions: ['csv'] }])) toast('Maten geëxporteerd'); } }, 'CSV'))));

    const line = (o, title, sub, extra = null, cls = '') => h('div', { class: `meas-row ${cls}`, onclick: (e) => { if (!e.target.closest('input, .tw')) select(o.id); } },
      h('div', { class: 'meas-main' }, extra, h('div', { class: 'meas-txt' }, h('div', { class: 'meas-title' }, title), sub ? h('div', { class: 'meas-sub' }, sub) : null)),
      measuredInput(o));

    // Toneel
    if (stages.length) {
      el.append(h('h5', {}, 'Toneel'));
      stages.forEach((s) => el.append(line(s, `${s.name || 'Toneel'} · ${m2(s.width)} × ${m2(s.depth)}`, `vloer op ${m2((s.position?.[1] || 0) + (s.height || 0))} hoogte`)));
    }

    // Rigging
    el.append(h('h5', {}, 'Rigging', h('small', {}, 'van voor (zaal) naar achter')));
    if (!rigs.length) el.append(h('div', { class: 'hint pad' }, 'Nog geen trussen of trekstangen.'));
    rigs.forEach((r, i) => {
      const isOpen = open.has(r.o.id);
      const tw = h('span', { class: 'tw', onclick: () => { isOpen ? open.delete(r.o.id) : open.add(r.o.id); renderPanel('maten'); } }, r.fx.length ? (isOpen ? '▾' : '▸') : '');
      const parts = [
        `onderkant ${m2(r.bottom)}`,
        stages.length ? `boven toneel ${m2(r.aboveStage)}` : null,
        r.fromFront != null ? (r.fromFront >= 0 ? `${m2(r.fromFront)} achter voorrand` : `${m2(-r.fromFront)} vóór voorrand`) : null,
        `${r.fx.length} fixtures${r.weight ? ` · ${kg(r.weight)}` : ''}`,
      ].filter(Boolean).join(' · ');
      el.append(line(r.o, `${r.o.name || (r.o.type === 'truss' ? 'Truss' : 'Trekstang')} · ${m2(r.o.length)}`, parts, tw, 'rig'));
      if (isOpen) r.fx.slice().sort((a, b) => (a.position?.[0] || 0) - (b.position?.[0] || 0)).forEach((f) => {
        const t = getType(f.typeId);
        el.append(line(f, `${f.fid ?? ''} · ${f.name || String(t?.name || '').split(' · ')[0]}`,
          `${m2((f.position?.[0] || 0) + (r.o.length || 0) / 2)} vanaf links${f.universe && f.address ? ` · ${f.universe}.${f.address}` : ''}${t?.physical?.weight ? ` · ${kg(t.physical.weight)}` : ''}`, null, 'sub'));
      });
      const nx = rigs[i + 1];
      if (nx) el.append(h('div', { class: 'meas-gap' }, `↕ ${m2(r.p.z - nx.p.z)} tot ${nx.o.name || 'volgende'}${Math.abs(r.bottom - nx.bottom) > 0.01 ? ` · ${m2(Math.abs(r.bottom - nx.bottom))} hoogteverschil` : ''}`));
    });

    // Decor en wanden
    if (other.length) {
      el.append(h('h5', {}, 'Decor, wanden en schermen'));
      other.forEach((o) => el.append(line(o, `${o.name || o.type} · ${m2(o.width)} × ${m2(o.height)}${o.depth ? ` × ${m2(o.depth)}` : ''}`, `staat op ${m2(o.position?.[1])}`)));
    }

    // Eigen notities (bv. plafondhoogte, laadperron, stroom)
    const notes = state.doc.notes || [];
    el.append(h('h5', {}, 'Eigen maten en notities', h('small', {}, 'bv. hoogte tot plafond, deurbreedte laadperron')));
    const saveNotes = (list) => { state.doc.notes = list; setDirty(true); commit('Notities'); };
    const nt = h('table', { class: 'meas-t notes' }, h('tbody', {}, ...notes.map((x, i) => {
      const lab = h('input', { class: 'inp', value: x.label || '', placeholder: 'Wat' });
      const val = h('input', { class: 'inp', value: x.value || '', placeholder: 'Maat / waarde' });
      [lab, val].forEach((inp) => {
        inp.addEventListener('keydown', (e) => e.stopPropagation());
        inp.addEventListener('change', () => { const l = notes.slice(); l[i] = { label: lab.value, value: val.value }; saveNotes(l); });
      });
      return h('tr', {}, h('td', {}, lab), h('td', {}, val),
        h('td', { class: 'del' }, h('button', { class: 'icon-btn', title: 'Weg', onclick: () => { const l = notes.slice(); l.splice(i, 1); saveNotes(l); renderPanel('maten'); } }, '×')));
    })));
    el.append(nt, h('button', { class: 'btn sm', style: { margin: '6px 12px 14px' }, onclick: () => { saveNotes([...notes, { label: '', value: '' }]); renderPanel('maten'); setTimeout(() => el.querySelector('.notes tr:last-child input')?.focus(), 30); } }, '+ Maat of notitie toevoegen'));
  };

  registerPanel('maten', { title: () => 'Maten', render });
  let pend = false;
  const soon = () => {
    if (pend) return; pend = true;
    requestAnimationFrame(() => {
      pend = false;
      const a = document.activeElement;
      if (a && a.tagName === 'INPUT' && a.closest('.meas')) return;
      renderPanel('maten');
    });
  };
  ['doc', 'changed'].forEach((e) => on(e, soon));
  on('object', ({ patch }) => { if (!patch.preview) soon(); });
}
