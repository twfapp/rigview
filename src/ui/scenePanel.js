// RigView – Venster 'Ontwerp': boom van alle objecten in de scène (trussen met hun fixtures).
// Klik = selecteren, dubbelklik = inzoomen, rechtsklik = menu, slot/oog = vergrendelen/verbergen.
import { h, icon, clear } from './dom.js';
import { state, on, select, getObj, updateObject, getType } from '../core/store.js';
import { registerPanel, renderPanel } from './docks.js';

export function initScenePanel(actions) {
  let query = '';
  const collapsed = new Set();
  let body = null, inp = null;
  const renderBody = () => { if (!body) return; const st = body.scrollTop; clear(body); renderScene(); body.scrollTop = st; };

  function objLabel(o) {
    if (o.type === 'fixture') return o.name || getType(o.typeId).name;
    return o.name || o.type;
  }

  function renderScene() {
    const objs = state.doc.objects;
    const sel = new Set(state.selection);
    const kids = new Map();
    objs.forEach((o) => { const k = o.parent || '_root'; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(o); });
    const match = (o) => !query || `${objLabel(o)} ${o.fid ?? ''}`.toLowerCase().includes(query);
    const hasMatch = (o) => match(o) || (kids.get(o.id) || []).some(hasMatch);
    const ordered = (list) => list.slice().sort((a, b) => {
      const af = a.type === 'fixture', bf = b.type === 'fixture';
      if (af && bf) return (a.fid || 0) - (b.fid || 0);
      if (af !== bf) return af ? 1 : -1;
      return 0;
    });

    const line = (o, depth) => {
      const ch = kids.get(o.id) || [];
      const open = !collapsed.has(o.id) || !!query;
      const row = h('div', { class: `tree-item ${sel.has(o.id) ? 'sel' : ''}`, style: { paddingLeft: 8 + depth * 14 + 'px' } },
        h('span', { class: 'tw', onclick: (e) => { e.stopPropagation(); collapsed.has(o.id) ? collapsed.delete(o.id) : collapsed.add(o.id); renderBody(); } }, ch.length ? (open ? '▾' : '▸') : ''),
        o.type === 'fixture' ? h('span', { class: 'fid' }, o.fid ?? '') : icon(o.type === 'truss' ? 'truss' : o.type, 'sm'),
        h('span', { class: 'nm', style: { opacity: o.hidden ? 0.45 : 1 } }, objLabel(o)),
        o.type === 'fixture' ? h('span', { class: 'badge' }, o.universe && o.address ? `${o.universe}.${o.address}` : '—') : (ch.length ? h('span', { class: 'badge' }, ch.length) : null),
        h('span', { class: 'act' },
          h('button', { class: `icon-btn ${o.locked ? 'on' : ''}`, title: o.locked ? 'Ontgrendelen' : 'Vergrendelen', onclick: (e) => { e.stopPropagation(); updateObject(o.id, { locked: !o.locked }, { label: 'Vergrendeling' }); } }, icon(o.locked ? 'lock' : 'unlock')),
          h('button', { class: `icon-btn ${o.hidden ? 'on' : ''}`, title: o.hidden ? 'Tonen' : 'Verbergen', onclick: (e) => { e.stopPropagation(); updateObject(o.id, { hidden: !o.hidden }, { label: 'Zichtbaarheid' }); } }, icon(o.hidden ? 'eyeoff' : 'eye'))));
      row.querySelectorAll('.svgi.sm svg').forEach((s) => { s.style.width = '14px'; s.style.height = '14px'; s.style.stroke = 'var(--text-3)'; s.style.fill = 'none'; s.style.strokeWidth = 1.6; });
      row.addEventListener('click', (e) => select(o.id, { toggle: e.shiftKey || e.metaKey || e.ctrlKey }));
      row.addEventListener('dblclick', () => actions.frame([o.id]));
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!sel.has(o.id)) select(o.id);
        actions.contextMenu(e.clientX, e.clientY);
      });
      body.append(row);
      if (open) ordered(ch).filter(hasMatch).forEach((c) => line(c, depth + 1));
    };
    ordered(kids.get('_root') || []).filter(hasMatch).forEach((o) => line(o, 0));
    if (!objs.length) body.append(h('div', { class: 'empty' }, h('b', {}, 'Lege scène'), 'Sleep iets uit de bibliotheek naar de 3D-weergave.'));
    body.append(h('div', { style: { height: '20px' } }));
  }

  function render(el) {
    clear(el);
    inp = h('input', { placeholder: 'Zoek in ontwerp… (naam of nummer)', value: query });
    inp.addEventListener('input', () => { query = inp.value.toLowerCase(); renderBody(); });
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    body = h('div', { class: 'scene-body' });
    el.append(h('div', { class: 'lib-search' }, h('div', { class: 'search' }, icon('search'), inp)), body);
    renderBody();
  }
  registerPanel('scene', { title: () => `Ontwerp (${state.doc.objects.length})`, render });
  let pend = false;
  const soon = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; if (document.activeElement === inp) renderBody(); else renderPanel('scene'); }); };
  ['doc', 'selection', 'object', 'changed'].forEach((e) => on(e, soon));
  on('show-scene', () => import('./docks.js').then((m) => m.showPanel('scene')));
}
