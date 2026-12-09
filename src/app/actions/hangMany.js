// RigView – meerdere lampen in één keer op een truss hangen en mooi verdelen.
// • nieuwe lampen uit de bibliotheek (met aantal, eventueel afwisselend met een tweede type)
// • of geselecteerde lampen die al in het ontwerp staan
// Verdeling: "gelijk" (gelijke ruimte tussen alle lampen, halve ruimte aan de uiteinden – ziet er
// altijd netjes uit, of je er nu 2, 4 of 6 hangt), "rand tot rand" of "vaste afstand".
import {
  state, getObj, getType, select, selectedObjs, addObjects, updateMany, commit, emit, nextFid, removeObjects,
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
  let exMode = 'keep'; // lampen die er al hangen: keep = laten hangen, spread = meeverdelen, replace = vervangen
  let alt = '';
  let fid = isNew ? nextFid() : null;
  let doPatch = true;
  const au = typeId ? autoAddress(typeId) : { universe: 1 };
  let uni = au.universe || 1, addr = typeId ? (findFreeAddress(uni, getType(typeId).channels.length, 1) || 1) : 1;
  let swaps = [], swapKey = '', picked = null;

  const r = (l, c, hint) => h('div', { class: 'row' }, h('label', {}, l), h('div', {}, c, hint ? h('div', { class: 'hint' }, hint) : null));
  const preview = h('div', { class: 'hang-preview' });
  const valBox = h('div', {});
  const exBox = h('div', {});

  const typeOpts = () => [...state.types.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const typeSel = h('select', { class: 'inp', onchange: (e) => { typeId = e.target.value; draw(); } }, ...typeOpts().map((t) => h('option', { value: t.id, selected: t.id === typeId }, t.name)));
  const altSel = h('select', { class: 'inp', onchange: (e) => { alt = e.target.value; draw(); } }, h('option', { value: '' }, '— niet afwisselen —'), ...typeOpts().map((t) => h('option', { value: t.id }, t.name)));
  const rigSel = h('select', { class: 'inp', onchange: (e) => { rigId = e.target.value; draw(); } }, ...allRigs.map((o) => h('option', { value: o.id, selected: o.id === rigId }, `${o.name || (o.type === 'pipe' ? 'Trekstang' : 'Truss')} · ${fmt(o.length || 6)} m`)));
  const modeBox = h('div', { class: 'seg' });
  const drawMode = () => modeBox.replaceChildren(...[['even', 'Gelijk verdeeld'], ['ends', 'Rand tot rand'], ['fixed', 'Vaste afstand']].map(([k, t]) => h('button', { class: `tb ${mode === k ? 'on' : ''}`, onclick: () => { mode = k; drawMode(); draw(); } }, t)));
  drawMode();

  const short = (id) => String(getType(id)?.name || '').replace(/·.*$/, '').trim().split(/\s+/).slice(-2).join(' ');

  // Het plan: welke lamp op welke plek. Bestaande lampen (bij meeverdelen) naar de dichtstbijzijnde
  // plek, de nieuwe/geselecteerde vullen de rest van links naar rechts. Daarna de wissels van de gebruiker.
  function plan() {
    const rig = getObj(rigId);
    const L = rig.length || 6;
    const others = children(rigId).filter((o) => o.type === 'fixture' && !existing.includes(o)).sort((a, b) => a.position[0] - b.position[0]);
    const movers = isNew
      ? Array.from({ length: count }, (_, k) => ({ kind: 'new', k, typeId: alt && k % 2 ? alt : typeId }))
      : [...existing].sort((a, b) => (ctx.viewport.worldPosition(a.id)?.x ?? 0) - (ctx.viewport.worldPosition(b.id)?.x ?? 0)).map((o) => ({ kind: 'sel', o }));
    const olds = exMode === 'spread' ? others : [];
    const n = movers.length + olds.length;
    const xs = spread(n, L, mode, mode === 'fixed' ? gap : margin);
    const { taken } = assign(xs, olds);
    const slots = new Array(n).fill(null);
    olds.forEach((o) => { slots[taken.get(o.id)] = { kind: 'old', o }; });
    let m = 0;
    for (let i = 0; i < n; i++) if (!slots[i]) slots[i] = movers[m++];
    const key = `${rigId}|${n}|${mode}|${exMode}`;
    if (key !== swapKey) { swaps = []; swapKey = key; picked = null; }
    for (const [a, b] of swaps) if (slots[a] && slots[b]) [slots[a], slots[b]] = [slots[b], slots[a]];
    // lampen die blijven hangen (laten hangen) en waar we op landen
    const staying = exMode === 'keep' ? others : [];
    const clash = staying.filter((o) => xs.some((x) => Math.abs(x - o.position[0]) < 0.3));
    return { rig, L, xs, slots, others, staying, clash, n };
  }

  function draw() {
    const { L, xs, slots, others, staying, clash, n } = plan();
    exBox.replaceChildren(others.length ? r(`Er hangen al ${others.length}`, h('div', { class: 'seg' }, ...[['keep', 'Laten hangen'], ['spread', 'Meeverdelen'], ['replace', 'Vervangen']].map(([k, t]) => h('button', { class: `tb ${exMode === k ? 'on' : ''}`, onclick: () => { exMode = k; draw(); } }, t))),
      exMode === 'keep' ? 'Ze blijven waar ze zijn; de nieuwe komen ertussen/ernaast.' : exMode === 'spread' ? 'Alles samen opnieuw gelijk verdeeld.' : 'De lampen die er nu hangen worden verwijderd.') : null);
    valBox.replaceChildren(mode === 'fixed'
      ? r('Afstand tussen lampen', numInput({ value: gap, unit: 'm', min: 0.1, max: 10, step: 0.05, onChange: (v) => { gap = v; draw(); } }))
      : r('Vrij aan de uiteinden', numInput({ value: margin, unit: 'm', min: 0, max: L / 2 - 0.05, step: 0.05, onChange: (v) => { margin = v; draw(); } }), mode === 'even' ? 'Bij 0 m: halve tussenruimte aan elke kant – altijd symmetrisch.' : null));
    const overflow = xs.some((x) => Math.abs(x) > L / 2 + 0.001);
    const between = n > 1 ? xs[1] - xs[0] : 0;
    const pct = (x) => `${((x + L / 2) / L) * 100}%`;
    const bar = h('div', { class: 'hp-bar' });
    // lampen die blijven hangen (grijs, niet aanklikbaar)
    staying.forEach((o) => bar.append(h('div', { class: 'hp-dot stay', style: { left: pct(o.position[0]) }, title: `${o.fid} hangt er al` }, h('span', {}, String(o.fid ?? '')))));
    slots.forEach((sl, i) => {
      const lbl = sl.kind === 'new' ? (alt ? (sl.typeId === alt ? 'B' : 'A') : String((fid || 0) + sl.k)) : String(sl.o.fid ?? '');
      const tip = sl.kind === 'new' ? `nieuw: ${short(sl.typeId)}` : sl.kind === 'old' ? `${sl.o.fid} hangt er al (meeverdeeld)` : `${sl.o.fid}`;
      bar.append(h('button', { class: `hp-dot ${sl.kind} ${picked === i ? 'picked' : ''}`, style: { left: pct(xs[i]) }, title: `${tip} – klik twee lampen om ze te wisselen`,
        onclick: () => { if (picked == null) picked = i; else { if (picked !== i) swaps.push([picked, i]); picked = null; } draw(); } }, h('span', {}, lbl)));
    });
    preview.replaceChildren(bar,
      h('div', { class: overflow || clash.length ? 'warn' : 'hint' }, overflow
        ? `Past niet: ${n} lampen met ${fmt(gap)} m ertussen is ${fmt(between * (n - 1))} m, de truss is ${fmt(L)} m.`
        : clash.length ? `Let op: ${clash.length} nieuwe plek(ken) vallen op een lamp die er al hangt (grijs). Kies "Meeverdelen" of "Vervangen".`
          : `${n} lamp${n === 1 ? '' : 'en'} ${exMode === 'keep' && staying.length ? `erbij (+${staying.length} die blijven hangen) ` : ''}op ${fmt(L)} m${n > 1 ? ` · ${fmt(between)} m hart-op-hart` : ''}`),
      h('div', { class: 'hint' }, alt ? 'A = eerste lamp, B = afwisselend type. ' : '', 'Klik op twee lampen om ze van plek te wisselen.'));
  }

  const body = h('div', { class: 'hang-form' },
    isNew ? r('Lamp', typeSel) : h('p', { class: 'hint' }, `${existing.length} geselecteerde lampen`),
    isNew ? r('Aantal', numInput({ value: count, decimals: 0, step: 1, min: 1, max: 80, onChange: (v) => { count = Math.max(1, Math.round(v)); draw(); } })) : null,
    isNew ? r('Afwisselen met', altSel, 'Bijv. spot / wash / spot / wash') : null,
    r('Op', rigSel),
    exBox,
    r('Verdeling', modeBox),
    valBox,
    preview,
    isNew ? h('div', {},
      r('Nummer vanaf', numInput({ value: fid, decimals: 0, step: 1, min: 1, onChange: (v) => { fid = Math.round(v); draw(); } })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: doPatch, onchange: (e) => (doPatch = e.target.checked) }), 'Meteen patchen'),
      r('Universe / adres', h('div', { style: { display: 'flex', gap: '6px' } },
        numInput({ value: uni, decimals: 0, step: 1, min: 1, onChange: (v) => (uni = Math.round(v)) }),
        numInput({ value: addr, decimals: 0, step: 1, min: 1, max: 512, onChange: (v) => (addr = Math.round(v)) })))) : null);
  draw();

  modal({
    title: isNew ? 'Lampen op een truss hangen' : 'Op truss hangen en verdelen',
    body,
    wide: true,
    actions: [{ label: 'Annuleren' }, { label: 'Ophangen', primary: true, onClick: () => {
      const { rig, xs, slots, others } = plan();
      const hangY = ctx.viewport.views.get(rigId)?.root.userData.hangY ?? -0.15;
      state.lastHangRig = rigId;
      if (isNew) state.lastFillType = typeId;
      if (exMode === 'replace' && others.length) removeObjects(others.map((o) => o.id));
      const oldMoves = slots.map((sl, i) => [sl, xs[i]]).filter(([sl]) => sl.kind === 'old');
      if (oldMoves.length) updateMany(oldMoves.map(([sl]) => sl.o.id), (o) => ({ position: [+oldMoves.find(([sl]) => sl.o.id === o.id)[1].toFixed(3), o.position[1], o.position[2]] }), { label: 'Verdeeld' });
      let made;
      if (isNew) {
        // nummers van links naar rechts in de volgorde van de nieuwe lampen
        const list = slots.map((sl, i) => [sl, xs[i]]).filter(([sl]) => sl.kind === 'new').sort((a, b) => a[0].k - b[0].k)
          .map(([sl, x]) => ({ type: 'fixture', typeId: sl.typeId, name: '', fid: fid + sl.k, parent: rigId, hang: true, position: [+x.toFixed(3), hangY, 0] }));
        made = addObjects(list, { record: false });
      } else {
        made = [];
        slots.forEach((sl, i) => { if (sl.kind !== 'sel') return; const o = sl.o; o.parent = rigId; o.hang = true; o.position = [+xs[i].toFixed(3), hangY, 0]; o.rotation = [0, 0, 0]; made.push(o); });
        emit('doc', { reason: 'reparent' });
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
      toast(`${made.length} lamp${made.length === 1 ? '' : 'en'} op ${rig.name || 'truss'}`);
    } }],
  });
}

// Twee lampen van plek wisselen (ook tussen twee trussen)
export function swapFixtures(a, b) {
  const A = getObj(a), B = getObj(b);
  if (!A || !B) return;
  const pa = { parent: A.parent, position: [...A.position], rotation: [...(A.rotation || [0, 0, 0])], hang: A.hang };
  const pb = { parent: B.parent, position: [...B.position], rotation: [...(B.rotation || [0, 0, 0])], hang: B.hang };
  Object.assign(A, pb); Object.assign(B, pa);
  emit('doc', { reason: 'reparent' });
  commit('Plekken gewisseld');
  toast(`${A.fid ?? ''} en ${B.fid ?? ''} van plek gewisseld`);
}
