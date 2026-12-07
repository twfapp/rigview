// RigView – Venster 'Universes': per universe een raster van 512 kanalen met de gepatchte fixtures
// als gekleurde blokken. Klik = selecteren, blok slepen naar een ander kanaal = herpatchen.
import { h, clear, toast } from './dom.js';
import { state, on, fixtures, getType, footprint, select, updateObject, patchConflicts } from '../core/store.js';
import { isUniverseLive } from '../core/dmx.js';
import { registerPanel, renderPanel } from './docks.js';
import { showContext } from '../app/contextmenu.js';

const hue = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; };

export function initUniversePanel() {
  let showEmpty = false;
  const render = (el) => {
    clear(el);
    el.classList.add('pane');
    const fx = fixtures().filter((f) => f.universe && f.address);
    const used = [...new Set(fx.map((f) => f.universe))].sort((a, b) => a - b);
    const list = used.length ? [...used] : [1];
    if (showEmpty || !used.length) list.push((used.length ? Math.max(...used) : 0) + 1);
    const conflicts = patchConflicts();
    const sel = new Set(state.selection);
    el.append(h('div', { class: 'toolbar' },
      h('span', { class: 'hint' }, `${used.length} universe${used.length === 1 ? '' : 's'} in gebruik · ${fx.length} gepatchte fixtures`),
      h('span', { style: { flex: 1 } }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: showEmpty, onchange: (e) => { showEmpty = e.target.checked; renderPanel('universe'); } }), 'Volgende lege universe tonen'),
      h('span', { class: 'hint' }, 'Sleep een blok om te herpatchen')));
    const wrap = h('div', { class: 'uni-wrap' });
    for (const u of list) {
      const inU = fx.filter((f) => f.universe === u);
      const occ = new Array(513).fill(null);
      inU.forEach((f) => { for (let i = 0; i < footprint(f); i++) { const a = f.address + i; if (a <= 512) occ[a] = occ[a] ? 'x' : f; } });
      const free = occ.slice(1).filter((x) => !x).length;
      const grid = h('div', { class: 'uni-grid' });
      for (let a = 1; a <= 512; a++) {
        const f = occ[a];
        const c = h('div', { class: 'uc', 'data-a': a });
        if (f === 'x') c.classList.add('conflict');
        else if (f) {
          const t = getType(f.typeId);
          c.style.background = `hsl(${hue(t.id)} 55% ${sel.has(f.id) ? 62 : 38}%)`;
          if (f.address === a) { c.classList.add('start'); c.textContent = f.fid ?? ''; c.draggable = true; }
          if (conflicts.has(f.id)) c.classList.add('conflict');
          if (sel.has(f.id)) c.classList.add('sel');
          c.title = `${f.fid ?? ''} ${f.name || t.name}\n${u}.${f.address}–${f.address + footprint(f) - 1} (${footprint(f)} kan.)`;
          c.addEventListener('click', (e) => select(f.id, { toggle: e.shiftKey || e.metaKey }));
          c.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!state.selection.includes(f.id)) select(f.id); showContext(e.clientX, e.clientY); });
          c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-rv-fixture', f.id); e.dataTransfer.effectAllowed = 'move'; });
        } else c.title = `${u}.${a} vrij`;
        if (a % 32 === 1) c.classList.add('row-start');
        c.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('application/x-rv-fixture')) { e.preventDefault(); c.classList.add('drop'); } });
        c.addEventListener('dragleave', () => c.classList.remove('drop'));
        c.addEventListener('drop', (e) => {
          e.preventDefault(); c.classList.remove('drop');
          const id = e.dataTransfer.getData('application/x-rv-fixture');
          const f2 = fixtures().find((x) => x.id === id);
          if (!f2) return;
          if (a + footprint(f2) - 1 > 512) return toast('Past niet meer in deze universe');
          updateObject(id, { universe: u, address: a }, { label: 'Herpatcht' });
        });
        grid.append(c);
      }
      wrap.append(h('div', { class: 'uni' },
        h('div', { class: 'uni-h' }, h('b', {}, `Universe ${u}`), h('span', { class: 'hint' }, `${512 - free}/512 gebruikt · ${inU.length} fixtures`),
          isUniverseLive(u) ? h('span', { class: 'live' }, '● live') : null),
        grid));
    }
    el.append(wrap);
  };
  registerPanel('universe', { title: () => 'Universes', render });
  let pend = false;
  const soon = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; renderPanel('universe'); }); };
  ['doc', 'selection', 'changed'].forEach((e) => on(e, soon));
  on('object', ({ patch }) => { if (!patch.preview) soon(); });
}
