// RigView – meerdere lampen in één keer op een truss hangen en mooi verdelen.
// • nieuwe lampen uit de bibliotheek (met aantal, eventueel afwisselend met een tweede type)
// • of geselecteerde lampen die al in het ontwerp staan
// Verdeling: "gelijk" (gelijke ruimte tussen alle lampen, halve ruimte aan de uiteinden – ziet er
// altijd netjes uit, of je er nu 2, 4 of 6 hangt), "rand tot rand" of "vaste afstand".
import {
  state, getObj, getType, select, selectedObjs, addObjects, updateMany, commit, emit, nextFid,
  findFreeAddress, autoPatch, children,
} from '../../core/store.js';
import { isMoving } from '../../core/library.js';
import { h, modal, numInput, toast } from '../../ui/dom.js';
import { ctx } from '../context.js';
import { defaultFocus, autoAddress, resolveFixtureItem } from './place.js';

const rigs = () => state.doc.objects.filter((o) => o.type === 'truss' || o.type === 'pipe');

// posities (lokale x op de truss) voor n lampen
export function spread(n, L, mode = 'even', val = 0) {
  if (n <= 0) return [];
  if (n === 1) return [0];
  if (mode === 'fixed') return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * val);
  const span = Math.max(0.1, L - 2 * val);
  if (mode === 'ends') return Array.from({ length: n }, (_, i) => -span / 2 + (span * i) / (n - 1));
  return Array.from({ length: n }, (_, i) => -span / 2 + (span * (i + 0.5)) / n);
}

const fmt = (x) => x.toFixed(2).replace('.', ',');

// bestaande lampen naar het dichtstbijzijnde vrije slot; geeft Map(id → slotindex)
function assign(xs, others) {
  const taken = new Map();
  const used = new Set();
  for (const o of others) {
    let best = -1, bd = Infinity;
    xs.forEach((x, i) => { if (used.has(i)) return; const d = Math.abs(x - o.position[0]); if (d < bd) { bd = d; best = i; } });
    used.add(best); taken.set(o.id, best);
  }
  return { taken, used };
}

// Alle lampen op een truss opnieuw gelijk verdelen
export function evenOutRig(rigId, mode = 'even', val = 0) {
  const rig = getObj(rigId);
  const kids = children(rigId).filter((o) => o.type === 'fixture').sort((a, b) => a.position[0] - b.position[0]);
  if (!kids.length) { toast('Er hangen geen lampen aan deze truss'); return; }
  const xs = spread(kids.length, rig.length || 6, mode, val);
  updateMany(kids.map((k) => k.id), (o, i) => ({ position: [+xs[i].toFixed(3), o.position[1], o.position[2]] }), { label: 'Gelijk verdeeld' });
  toast(`${kids.length} lampen gelijk verdeeld over ${rig.name || 'truss'}`);
}

/**
 * opts: { item } (bibliotheek-item, nieuw) | { ids } (bestaande lampen) ; rigId optioneel
 */
export async function hangDialog(opts = {}) {
  let typeId = null;
  if (opts.item) {
    typeId = await resolveFixtureItem(opts.item);
    if (!typeId) return;
  }
  const existing = (opts.ids || []).map(getObj).filter((o) => o && o.type === 'fixture');
  const isNew = !existing.length;
  if (isNew && !typeId) typeId = state.lastFillType && state.types.has(state.lastFillType) ? state.lastFillType : [...state.types.keys()][0];
  const allRigs = rigs();
  if (!allRigs.length) { toast('Er is nog geen truss of trekstang. Voeg er eerst een toe (Toevoegen → Truss).', 5000); return; }

  const selRig = opts.rigId ? getObj(opts.rigId) : selectedObjs().find((o) => o.type === 'truss' || o.type === 'pipe');
  let rigId = (selRig || allRigs.find((r) => r.id === state.lastHangRig) || allRigs[0]).id;
  let count = isNew ? 4 : existing.length;
  let mode = 'even', margin = 0, gap = 1.5;
  let withExisting = true;
  let alt = '';
  let fid = isNew ? nextFid() : null;
  let doPatch = true;
  const au = typeId ? autoAddress(typeId) : { universe: 1 };
  let uni = au.universe || 1, addr = typeId ? (findFreeAddress(uni, getType(typeId).channels.length, 1) || 1) : 1;

  const r = (l, c, hint) => h('div', { class: 'row' }, h('label', {}, l), h('div', {}, c, hint ? h('div', { class: 'hint' }, hint) : null));
  const preview = h('div', { class: 'hang-preview' });
  const valBox = h('div', {});

  const typeOpts = () => [...state.types.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const typeSel = h('select', { class: 'inp', onchange: (e) => { typeId = e.target.value; draw(); } }, ...typeOpts().map((t) => h('option', { value: t.id, selected: t.id === typeId }, t.name)));
  const altSel = h('select', { class: 'inp', onchange: (e) => { alt = e.target.value; draw(); } }, h('option', { value: '' }, '— niet afwisselen —'), ...typeOpts().map((t) => h('option', { value: t.id }, t.name)));
  const rigSel = h('select', { class: 'inp', onchange: (e) => { rigId = e.target.value; draw(); } }, ...allRigs.map((o) => h('option', { value: o.id, selected: o.id === rigId }, `${o.name || (o.type === 'pipe' ? 'Trekstang' : 'Truss')} · ${fmt(o.length || 6)} m`)));
  const modeBox = h('div', { class: 'seg' });
  const drawMode = () => modeBox.replaceChildren(...[['even', 'Gelijk verdeeld'], ['ends', 'Rand tot rand'], ['fixed', 'Vaste afstand']].map(([k, t]) => h('button', { class: `tb ${mode === k ? 'on' : ''}`, onclick: () => { mode = k; drawMode(); draw(); } }, t)));
  drawMode();
  const exCheck = h('input', { type: 'checkbox', checked: withExisting, onchange: (e) => { withExisting = e.target.checked; draw(); } });

  // tekening van de truss met de posities
  function draw() {
    const rig = getObj(rigId);
    const L = rig.length || 6;
    const others = children(rigId).filter((o) => o.type === 'fixture' && !existing.includes(o));
    const nNew = isNew ? count : existing.length;
    const n = nNew + (withExisting ? others.length : 0);
    const xs = spread(n, L, mode, mode === 'fixed' ? gap : margin);
    const { used } = assign(xs, withExisting ? [...others].sort((a, b) => a.position[0] - b.position[0]) : []);
    valBox.replaceChildren(mode === 'fixed'
      ? r('Afstand tussen lampen', numInput({ value: gap, unit: 'm', min: 0.1, max: 10, step: 0.05, onChange: (v) => { gap = v; draw(); } }))
      : r('Vrij aan de uiteinden', numInput({ value: margin, unit: 'm', min: 0, max: L / 2 - 0.05, step: 0.05, onChange: (v) => { margin = v; draw(); } }), mode === 'even' ? 'Bij 0 m: halve tussenruimte aan elke kant – altijd symmetrisch.' : null));
    const W = 460, pad = 14, sc = (W - pad * 2) / L;
    const overflow = xs.some((x) => Math.abs(x) > L / 2 + 0.001);
    const between = n > 1 ? xs[1] - xs[0] : 0;
    preview.replaceChildren(
      h('div', { html: `<svg viewBox="0 0 ${W} 54" width="100%"><rect x="${pad}" y="14" width="${W - pad * 2}" height="8" fill="#888" rx="2"/>${xs.map((x, i) => `<circle cx="${pad + (x + L / 2) * sc}" cy="34" r="7" fill="${used.has(i) ? '#7aa7ff' : '#f5c518'}"/>`).join('')}</svg>` }),
      h('div', { class: overflow ? 'warn' : 'hint' }, overflow
        ? `Past niet: ${n} lampen met ${fmt(gap)} m ertussen is ${fmt(between * (n - 1))} m, de truss is ${fmt(L)} m.`
        : `${n} lamp${n === 1 ? '' : 'en'} op ${fmt(L)} m${n > 1 ? ` · ${fmt(between)} m hart-op-hart` : ''}${withExisting && others.length ? ` · blauw = hangt er al` : ''}`));
  }

  const body = h('div', { class: 'hang-form' },
    isNew ? r('Lamp', typeSel) : h('p', { class: 'hint' }, `${existing.length} geselecteerde lampen`),
    isNew ? r('Aantal', numInput({ value: count, decimals: 0, step: 1, min: 1, max: 80, onChange: (v) => { count = Math.max(1, Math.round(v)); draw(); } })) : null,
    isNew ? r('Afwisselen met', altSel, 'Bijv. spot / wash / spot / wash') : null,
    r('Op', rigSel),
    r('Verdeling', modeBox),
    valBox,
    h('label', { class: 'check' }, exCheck, 'Lampen die er al hangen meeverdelen'),
    preview,
    isNew ? h('div', {},
      r('Nummer vanaf', numInput({ value: fid, decimals: 0, step: 1, min: 1, onChange: (v) => (fid = Math.round(v)) })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: doPatch, onchange: (e) => (doPatch = e.target.checked) }), 'Meteen patchen'),
      r('Universe / adres', h('div', { style: { display: 'flex', gap: '6px' } },
        numInput({ value: uni, decimals: 0, step: 1, min: 1, onChange: (v) => (uni = Math.round(v)) }),
        numInput({ value: addr, decimals: 0, step: 1, min: 1, max: 512, onChange: (v) => (addr = Math.round(v)) })))) : null);
  draw();

  modal({
    title: isNew ? 'Lampen op een truss hangen' : 'Op truss hangen en verdelen',
    body,
    actions: [{ label: 'Annuleren' }, { label: 'Ophangen', primary: true, onClick: () => {
      const rig = getObj(rigId);
      const L = rig.length || 6;
      const hangY = ctx.viewport.views.get(rigId)?.root.userData.hangY ?? -0.15;
      state.lastHangRig = rigId;
      if (isNew) state.lastFillType = typeId;
      const others = withExisting ? children(rigId).filter((o) => o.type === 'fixture' && !existing.includes(o)).sort((a, b) => a.position[0] - b.position[0]) : [];
      const nNew = isNew ? count : existing.length;
      const n = nNew + others.length;
      const xs = spread(n, L, mode, mode === 'fixed' ? gap : margin);
      // nieuwe/geselecteerde lampen en de bestaande samen van links naar rechts; bestaande houden hun volgorde
      // bestaande lampen naar het dichtstbijzijnde slot, de rest is voor de nieuwe
      const { taken: tk, used: taken } = assign(xs, others);
      const otherPos = new Map(others.map((o) => [o.id, xs[tk.get(o.id)]]));
      const freeX = xs.filter((_, i) => !taken.has(i));
      if (others.length) updateMany(others.map((o) => o.id), (o) => ({ position: [+otherPos.get(o.id).toFixed(3), o.position[1], o.position[2]] }), { label: 'Verdeeld' });
      let made;
      if (isNew) {
        const list = freeX.map((x, i) => ({ type: 'fixture', typeId: alt && i % 2 ? alt : typeId, name: '', fid: fid + i, parent: rigId, hang: true, position: [+x.toFixed(3), hangY, 0] }));
        made = addObjects(list, { record: false });
      } else {
        const sorted = [...existing].sort((a, b) => (ctx.viewport.worldPosition(a.id)?.x ?? 0) - (ctx.viewport.worldPosition(b.id)?.x ?? 0));
        sorted.forEach((o, i) => { o.parent = rigId; o.hang = true; o.position = [+freeX[i].toFixed(3), hangY, 0]; o.rotation = [0, 0, 0]; });
        emit('doc', { reason: 'reparent' });
        made = sorted;
      }
      // richtpunt voor vaste (niet-bewegende) lampen
      made.forEach((o) => {
        if (isMoving(getType(o.typeId))) return;
        const wp = ctx.viewport.worldPosition(o.id);
        if (wp) { o.focus = defaultFocus(wp); emit('object', { id: o.id, patch: { focus: o.focus } }); }
      });
      if (isNew && doPatch) autoPatch(made.map((m) => m.id), uni, addr);
      else commit(isNew ? `${made.length} lampen opgehangen` : 'Opgehangen en verdeeld');
      select(made.map((m) => m.id));
      toast(`${made.length} lamp${made.length === 1 ? '' : 'en'} op ${rig.name || 'truss'}${others.length ? ` (samen met ${others.length} die er al hingen)` : ''}`);
    } }],
  });
}
