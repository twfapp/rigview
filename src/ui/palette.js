// RigView – Zoek een functie (⌘K): typ wat je zoekt ("gdtf", "patch hog", "haze", "101")
// en kies met ↑↓ + Enter. Zoekt in alle menu's, de instellingen en de fixtures in je ontwerp.
import { h, clear } from './dom.js';
import { state, fixtures, getType, select, emit } from '../core/store.js';
import { commands } from '../app/commands.js';

const SETTINGS = [
  ['algemeen', 'Instellingen › Algemeen', 'eenheden taal opstarten'],
  ['weergave', 'Instellingen › Rendering', 'kwaliteit haze bloom schaduwen fps snelheid mac traag'],
  ['vensters', 'Instellingen › Vensters & indeling', 'panelen layout breedte'],
  ['thema', 'Instellingen › Uiterlijk', 'thema kleuren accent grootte interface'],
  ['koppelingen', 'Instellingen › Console & DMX', 'art-net sacn netwerkkaart universe magicq hog'],
  ['bibliotheek', 'Instellingen › Bibliotheek', 'gdtf share open fixture library bronnen account'],
  ['bewerken', 'Instellingen › Bewerken', 'raster snap stappen'],
  ['toetsen', 'Instellingen › Sneltoetsen', 'toetsenbord shortcuts'],
  ['over', 'Instellingen › Over & updates', 'versie update'],
];

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function score(text, words) {
  const t = norm(text);
  let sc = 0;
  for (const w of words) {
    const i = t.indexOf(w);
    if (i < 0) return -1;
    sc += i === 0 ? 3 : (t[i - 1] === ' ' ? 2 : 1);
  }
  return sc;
}

let open = null;

export function openPalette(initial = '') {
  if (open) { open.inp.focus(); return; }
  const inp = h('input', { class: 'pal-inp', placeholder: 'Zoek een functie, instelling of fixturenummer…', value: initial });
  const list = h('div', { class: 'pal-list' });
  const box = h('div', { class: 'pal' }, h('div', { class: 'pal-top' }, inp, h('span', { class: 'kbd' }, 'esc')), list);
  const bg = h('div', { class: 'pal-bg' }, box);
  let items = [], idx = 0;

  const close = () => { bg.remove(); open = null; };
  const run = (it) => { close(); setTimeout(() => it.run(), 10); };

  const build = () => {
    const q = inp.value.trim();
    const words = norm(q).split(/\s+/).filter(Boolean);
    const out = [];
    for (const c of commands()) {
      if (c.when && !c.when()) continue;
      const sc = words.length ? score(`${c.label} ${c.menu} ${c.kw || ''}`, words) : 0;
      if (sc < 0) continue;
      out.push({ label: c.label, where: c.menu, key: c.key, run: c.run, sc: sc + (words.length && score(c.label, words) >= 0 ? 5 : 0) });
    }
    for (const [page, label, kw] of SETTINGS) {
      const sc = words.length ? score(`${label} ${kw}`, words) : -1;
      if (sc >= 0) out.push({ label, where: 'Instellingen', run: () => window.__rvActions?.settings(page), sc });
    }
    if (words.length) {
      // fixtures in het ontwerp: op nummer of naam
      const fx = fixtures().filter((f) => {
        const t = getType(f.typeId);
        return score(`${f.fid ?? ''} ${f.name || ''} ${t?.name || ''} ${t?.manufacturer || ''}`, words) >= 0;
      }).slice(0, 8);
      fx.forEach((f) => out.push({ label: `${f.fid ?? ''} · ${f.name || getType(f.typeId)?.name}`, where: 'Ontwerp', run: () => { select(f.id); window.__rvActions?.frame([f.id]); }, sc: String(f.fid) === q ? 20 : 1 }));
      out.push({ label: `Zoek “${q}” in de bibliotheek`, where: 'Bibliotheek', run: () => { window.__rvActions?.showPanel('lib'); setTimeout(() => emit('library-query', q), 60); }, sc: 0.5 });
    }
    out.sort((a, b) => b.sc - a.sc);
    items = out.slice(0, 40);
    idx = 0;
    draw();
  };

  const draw = () => {
    clear(list);
    if (!items.length) { list.append(h('div', { class: 'pal-empty' }, 'Niets gevonden')); return; }
    let lastWhere = null;
    items.forEach((it, i) => {
      if (!inp.value.trim() && it.where !== lastWhere) { list.append(h('div', { class: 'pal-group' }, it.where)); lastWhere = it.where; }
      const r = h('div', { class: `pal-row ${i === idx ? 'on' : ''}` },
        h('span', { class: 'lb' }, it.label),
        inp.value.trim() ? h('span', { class: 'wh' }, it.where) : null,
        it.key ? h('span', { class: 'kbd' }, it.key) : null);
      r.addEventListener('mousemove', () => { if (idx !== i) { idx = i; draw(); } });
      r.addEventListener('click', () => run(it));
      list.append(r);
    });
    list.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' });
  };

  inp.addEventListener('input', build);
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[idx]) run(items[idx]); }
  });
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  document.body.append(bg);
  open = { inp };
  build();
  inp.focus();
}
