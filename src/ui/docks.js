// RigView – Vensters (zoals de 'sheets' in Capture): elk venster is een tabblad dat je links,
// rechts of onder kunt zetten, of kunt verbergen. Tab slepen naar een andere kant = verplaatsen,
// rechtsklik op een tab = menu. Wat waar staat wordt per Mac onthouden (prefs.layout.place).
import { h, icon, clear, contextMenu } from './dom.js';
import { on, emit, state } from '../core/store.js';
import { getPrefs, setPref } from '../core/prefs.js';

let forceBottom = false; // in Bouwen tóch een ondervenster tonen als je erom vraagt
const panels = new Map(); // id -> { id, title, icon, body, render, badge }
const docks = {};          // left | right | bottom -> { el, tabs, body }
export const DOCK_NAMES = { left: 'Links', right: 'Rechts', bottom: 'Onder' };

export const PANEL_DEFAULTS = {
  lib: 'left', scene: 'left', props: 'right', maten: 'right', tour: 'right', patch: 'bottom', universe: 'bottom', prog: 'bottom', dmx: 'bottom', net: 'bottom', rec: 'bottom', pcheck: 'bottom',
};
export const DEFAULT_ACTIVE = { left: 'lib', right: 'props', bottom: 'patch' };

const place = () => {
  const L = getPrefs().layout;
  if (!L.place) {
    // oude instellingen (lib/props/dock) omzetten
    const p = { ...PANEL_DEFAULTS };
    if (L.lib) { p.lib = L.lib; p.scene = L.lib; }
    if (L.props) p.props = L.props;
    if (L.dock === 'hidden') ['patch', 'universe', 'prog', 'dmx', 'net'].forEach((k) => (p[k] = 'hidden'));
    setPref('layout.place', p);
  }
  return { ...PANEL_DEFAULTS, ...getPrefs().layout.place };
};
const activeMap = () => ({ ...DEFAULT_ACTIVE, ...(getPrefs().layout.active || {}) });

export function registerPanel(id, { title, icon: ic, render, badge }) {
  const body = h('div', { class: 'panel-body', 'data-panel': id });
  const p = { id, title, icon: ic, body, render: render || (() => {}), badge };
  panels.set(id, p);
  return p;
}

export const panelList = () => [...panels.values()];
export const panelWhere = (id) => place()[id] || 'hidden';

// Is het venster nu zichtbaar (actief tabblad in een zichtbare dock)?
export function isPanelShown(id) {
  const w = panelWhere(id);
  if (w === 'hidden') return false;
  if (w === 'bottom' && document.getElementById('app').classList.contains('bottom-collapsed')) return false;
  if (w === 'bottom' && state.doc?.settings?.viewMode === 'build' && getPrefs().layout.hideDockInBuild !== false && !forceBottom) return false;
  return activeFor(w) === id;
}

function idsIn(where) { const P = place(); return [...panels.keys()].filter((k) => P[k] === where); }
function activeFor(where) {
  const ids = idsIn(where);
  const a = activeMap()[where];
  return ids.includes(a) ? a : ids[0] || null;
}

export function renderPanel(id) {
  const p = panels.get(id);
  if (p && isPanelShown(id)) p.render(p.body);
}

// Venster tonen (en zo nodig van 'verborgen' terugzetten op zijn standaardplek)
export function showPanel(id) {
  if (!panels.has(id)) return;
  let w = panelWhere(id);
  if (w === 'hidden') { w = PANEL_DEFAULTS[id] || 'right'; movePanel(id, w, { silent: true }); }
  if (w === 'bottom') { document.getElementById('app').classList.remove('bottom-collapsed'); forceBottom = true; }
  setPref('layout.active', { ...activeMap(), [w]: id });
  layoutDocks();
}

export function hidePanel(id) { movePanel(id, 'hidden'); }
export function togglePanel(id) { isPanelShown(id) ? hidePanel(id) : showPanel(id); }

export function movePanel(id, where, { silent = false } = {}) {
  const P = place();
  P[id] = where;
  setPref('layout.place', P);
  if (where !== 'hidden' && !silent) setPref('layout.active', { ...activeMap(), [where]: id });
}

function tabMenu(id, x, y) {
  const w = panelWhere(id);
  contextMenu(x, y, [
    ...Object.entries(DOCK_NAMES).map(([k, n]) => ({ label: `Naar ${n.toLowerCase()}`, checked: w === k, disabled: w === k, onClick: () => movePanel(id, k) })),
    '-',
    { label: 'Venster sluiten', onClick: () => hidePanel(id) },
  ], { title: panels.get(id).title() });
}

function drawTabs(where) {
  const d = docks[where];
  const ids = idsIn(where);
  const act = activeFor(where);
  const collapsed = where === 'bottom' && document.getElementById('app').classList.contains('bottom-collapsed');
  clear(d.tabs);
  for (const id of ids) {
    const p = panels.get(id);
    const b = h('button', { class: `tab ${id === act && !collapsed ? 'on' : ''}`, draggable: 'true', 'data-id': id, title: 'Klik = tonen · sleep naar een andere kant · rechtsklik = menu' },
      p.title(), p.badge ? p.badge() : null);
    b.addEventListener('click', () => { if (where === 'bottom') document.getElementById('app').classList.remove('bottom-collapsed'); setPref('layout.active', { ...activeMap(), [where]: id }); });
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); tabMenu(id, e.clientX, e.clientY); });
    b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-rv-panel', id); e.dataTransfer.effectAllowed = 'move'; document.body.classList.add('panel-drag'); });
    b.addEventListener('dragend', () => document.body.classList.remove('panel-drag'));
    d.tabs.append(b);
  }
  const tools = h('div', { class: 'right' });
  if (where === 'bottom') tools.append(h('button', { class: 'icon-btn', title: collapsed ? 'Uitklappen' : 'Inklappen', onclick: () => { document.getElementById('app').classList.toggle('bottom-collapsed'); layoutDocks(); } }, icon(collapsed ? 'chev' : 'chevd')));
  if (act) tools.append(h('button', { class: 'icon-btn', title: 'Venster-menu', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); tabMenu(act, r.left, r.bottom + 4); } }, '⋯'));
  d.tabs.append(tools);
}

function drawDock(where) {
  drawTabs(where);
  const d = docks[where];
  const ids = idsIn(where);
  const act = activeFor(where);
  const collapsed = where === 'bottom' && document.getElementById('app').classList.contains('bottom-collapsed');
  // inhoud: alleen het actieve venster
  for (const c of [...d.body.children]) if (c.dataset.panel !== act) c.remove();
  if (act && !collapsed) {
    const p = panels.get(act);
    if (p.body.parentNode !== d.body) d.body.append(p.body);
    p.render(p.body);
  } else if (collapsed) clear(d.body);
  d.el.classList.toggle('empty', !ids.length);
}

export function layoutDocks() {
  const L = getPrefs().layout;
  const app = document.getElementById('app');
  Object.keys(docks).forEach(drawDock);
  // in Bouwen-modus de onderbalk (patch, programmer…) weg: meer ruimte voor het 3D-beeld
  const buildHide = state.doc?.settings?.viewMode === 'build' && L.hideDockInBuild !== false && !forceBottom;
  const hasL = idsIn('left').length > 0, hasR = idsIn('right').length > 0, hasB = idsIn('bottom').length > 0 && !buildHide;
  app.style.setProperty('--left-w', hasL ? `${L.leftW}px` : '0px');
  app.style.setProperty('--right-w', hasR ? `${L.rightW}px` : '0px');
  app.style.setProperty('--bottom-h', `${L.dockH}px`);
  app.classList.toggle('dock-hidden', !hasB);
  document.getElementById('sideL').style.display = hasL ? '' : 'none';
  document.getElementById('sideR').style.display = hasR ? '' : 'none';
  emit('docks');
}

// Vensters opnieuw tekenen als hun data verandert (alleen de zichtbare)
export function refreshPanels(ids) { (ids || [...panels.keys()]).forEach(renderPanel); }

export function initDocks() {
  for (const [where, id] of [['left', 'sideL'], ['right', 'sideR'], ['bottom', 'bottom']]) {
    const el = document.getElementById(id);
    clear(el);
    const tabs = h('div', { class: 'tabs dock-tabs' });
    const body = h('div', { class: 'dock-body' });
    el.append(tabs, body);
    // tab hierheen slepen = venster verplaatsen
    el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('application/x-rv-panel')) { e.preventDefault(); el.classList.add('drop-target'); } });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop-target'); });
    el.addEventListener('drop', (e) => {
      const pid = e.dataTransfer.getData('application/x-rv-panel');
      el.classList.remove('drop-target');
      if (pid) { e.preventDefault(); movePanel(pid, where); }
    });
    docks[where] = { el, tabs, body };
  }
  // tabtitels (aantallen, conflicten) bijwerken
  let pend = false;
  const tabsSoon = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; Object.keys(docks).forEach(drawTabs); }); };
  ['doc', 'changed'].forEach((e) => on(e, tabsSoon));
  let lastMode = null;
  on('settings', () => { const m = state.doc.settings.viewMode; if (m !== lastMode) { lastMode = m; forceBottom = false; layoutDocks(); } });
  on('doc', ({ reason } = {}) => { if (reason === 'load') { lastMode = state.doc.settings.viewMode; forceBottom = false; layoutDocks(); } });
}
