// RigView – "Klopt niet": vanuit Live DMX zelf de juiste gobo of kleur kiezen voor de stand die de
// tafel nu stuurt. RigView onthoudt dat voor deze lamp (alle fixtures van dit type).
import { h, modal, toast } from './dom.js';
import { rebuildTypes, emit } from '../core/store.js';
import { loadLibrary, addToLibrary } from '../core/userLibrary.js';
import { goboChoices } from '../core/wheels.js';
import GOBO_LIST from '../data/goboList.json';

const src = (g) => (g.startsWith('data:') ? g : `./gobos/${g}`);

function libType(t) {
  return loadLibrary().find((x) => x.id === t.id) || null;
}

export const canFix = (t) => !!libType(t);

// Slot dat bij deze waarde hoort; bestaat er geen, dan een nieuw slot rond de waarde
function slotFor(list, val) {
  let i = list.findIndex((s) => val >= s.from && val <= s.to);
  if (i < 0) { list.push({ from: Math.max(0, val - 2), to: Math.min(255, val + 2), name: `Stand ${val}` }); list.sort((a, b) => a.from - b.from); i = list.findIndex((s) => val >= s.from && val <= s.to); }
  return i;
}

function save(lt, key, list, what) {
  const n = { ...lt, [key]: list, wheelsEdited: true };
  addToLibrary([n]);
  rebuildTypes();
  emit('doc', { reason: 'types' });
  toast(`${what} onthouden voor ${lt.name}`);
}

export function fixGobo(t, second, val) {
  const lt = libType(t);
  if (!lt) { toast('Deze lamp staat niet in Mijn bibliotheek; zet hem daar eerst in.'); return; }
  const key = second ? 'gobo2' : 'gobo';
  const list = (lt[key] || []).map((s) => ({ ...s }));
  const i = slotFor(list, val);
  const pick = (img) => { list[i] = { ...list[i], img, name: img ? (list[i].name || 'Gobo') : 'Open' }; save(lt, key, list, `Gobo bij waarde ${val}`); m.close(); };
  const own = goboChoices(lt);
  const grid = (items) => h('div', { class: 'gobo-pick' }, ...items.map((g) => h('button', { class: 'gp', title: g, onclick: () => pick(g) }, h('img', { src: src(g), loading: 'lazy' }))));
  const search = h('input', { class: 'inp', placeholder: 'Zoek op map, bv. Martin, Robe, Others…' });
  const allBox = h('div', {});
  const drawAll = () => { const q = search.value.trim().toLowerCase(); allBox.replaceChildren(grid(GOBO_LIST.filter((g) => !q || g.toLowerCase().includes(q)).slice(0, 240))); };
  search.addEventListener('input', drawAll);
  drawAll();
  const m = modal({
    title: `Gobo kiezen · waarde ${val}`,
    wide: true,
    body: h('div', {},
      h('p', { class: 'hint' }, `Je tafel stuurt ${val} op het ${second ? '2e ' : ''}gobowiel. Klik de gobo die de lamp echt laat zien. Dit geldt voor alle ${lt.name}.`),
      h('button', { class: 'btn', onclick: () => pick(null) }, 'Open (geen gobo)'),
      own.length ? h('h4', {}, 'Gobo\'s van deze lamp') : null, own.length ? grid(own) : null,
      h('h4', {}, 'Alle gobo\'s'), search, allBox),
    actions: [{ label: 'Annuleren' }],
  });
}

const SWATCHES = ['#ffffff', '#ff0000', '#ff4000', '#ff8000', '#ffbf00', '#ffff00', '#80ff00', '#00ff00', '#00ff80', '#00ffff', '#0080ff', '#0000ff', '#4000ff', '#8000ff', '#ff00ff', '#ff0080', '#ffb380', '#ffd9b3', '#cce6ff', '#99ccff'];

export function fixColor(t, second, val) {
  const lt = libType(t);
  if (!lt) { toast('Deze lamp staat niet in Mijn bibliotheek; zet hem daar eerst in.'); return; }
  const key = second ? 'wheel2' : 'wheel';
  const list = (lt[key] || []).map((s) => ({ ...s }));
  const i = slotFor(list, val);
  const pick = (color) => { list[i] = { ...list[i], color, name: list[i].name || color }; save(lt, key, list, `Kleur bij waarde ${val}`); m.close(); };
  const inp = h('input', { type: 'color', value: list[i].color || '#ffffff' });
  const m = modal({
    title: `Kleur kiezen · waarde ${val}`,
    body: h('div', {},
      h('p', { class: 'hint' }, `Je tafel stuurt ${val} op het ${second ? '2e ' : ''}kleurwiel. Kies de kleur die de lamp echt geeft. Dit geldt voor alle ${lt.name}.`),
      h('div', { class: 'color-pick' }, ...SWATCHES.map((c) => h('button', { class: 'cp', style: { background: c }, title: c, onclick: () => pick(c) }))),
      h('div', { class: 'row', style: { marginTop: '10px', display: 'flex', gap: '8px', alignItems: 'center' } }, 'Eigen kleur:', inp, h('button', { class: 'btn primary', onclick: () => pick(inp.value) }, 'Gebruiken'))),
    actions: [{ label: 'Annuleren' }],
  });
}
