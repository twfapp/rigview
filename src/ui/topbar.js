import { h, icon, clear } from './dom.js';
import { state, on, undo, redo, canUndo, canRedo, setSetting } from '../core/store.js';
import { dmxStatus, liveUniverses } from '../core/dmx.js';
import { openSettings } from './settings.js';
import { contextMenu } from './dom.js';
import { MENUS, menuItems } from '../app/commands.js';
import { openPalette } from './palette.js';
import { accountButton } from './account.js';

const IS_MAC = /mac/i.test(navigator.platform || navigator.userAgent);

export function initTopbar(el, actions) {
  const tb = (name, title, onClick, extra = {}) => h('button', { class: 'tb', title, onclick: onClick, ...extra }, icon(name));

  const docName = h('span', { class: 'doc' });
  const undoB = tb('undo', 'Ongedaan maken (⌘Z)', () => undo());
  const redoB = tb('redo', 'Opnieuw (⇧⌘Z)', () => redo());

  const tools = {
    select: tb('select', 'Selecteren (Q)', () => actions.setTool('select')),
    move: tb('move', 'Verplaatsen (W)', () => actions.setTool('move')),
    rotate: tb('rotate', 'Draaien (E)', () => actions.setTool('rotate')),
  };
  const measureB = tb('ruler', 'Meten (M)', () => (actions.viewport().measure ? actions.viewport().endMeasure({ keep: false }) : actions.viewport().startMeasure()));
  const aimB = tb('target', 'Richten op klik (A) — selecteer eerst fixtures', () => actions.aimSelected());
  const modeB = {
    stage: h('button', { class: 'tb', title: 'Stage: licht, haze en bundels (Tab wisselt)', onclick: () => setSetting('viewMode', 'stage') }, icon('bulb'), h('span', { class: 'lbl' }, 'Stage')),
    build: h('button', { class: 'tb', title: 'Bouwen: droog beeld met maten (Tab wisselt)', onclick: () => setSetting('viewMode', 'build') }, icon('grid'), h('span', { class: 'lbl' }, 'Bouwen')),
  };
  // Menubalk: alle functies op een vaste plek (zelfde lijst als ⌘K en de Mac-menubalk)
  let openMenu = null;
  const menuBtns = MENUS.map((name) => {
    const b = h('button', { class: 'mb' }, name);
    const show = () => {
      const r = b.getBoundingClientRect();
      menuBtns.forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      openMenu = name;
      const m = contextMenu(r.left, r.bottom + 2, menuItems(name));
      // menu gesloten → knop uit
      const obs = new MutationObserver(() => { if (!document.body.contains(m)) { obs.disconnect(); b.classList.remove('on'); if (openMenu === name) openMenu = null; } });
      obs.observe(document.body, { childList: true });
    };
    b.addEventListener('mousedown', (e) => { e.stopPropagation(); if (openMenu === name) { document.querySelectorAll('.ctx').forEach((c) => c.remove()); return; } show(); });
    b.addEventListener('mouseenter', () => { if (openMenu && openMenu !== name) { document.querySelectorAll('.ctx').forEach((c) => c.remove()); show(); } });
    return b;
  });
  const menubar = h('div', { class: 'menubar' }, ...menuBtns);

  const search = h('button', { class: 'tb search-btn', title: 'Zoek een functie, instelling of fixture (⌘K)', onclick: () => openPalette() },
    icon('search'), h('span', { class: 'ph' }, 'Zoek functie…'), h('span', { class: 'kbd' }, IS_MAC ? '⌘K' : 'Ctrl K'));

  const gear = h('button', { class: 'tb', title: 'Instellingen (⌘,)', onclick: () => openSettings() }, icon('gear'));

  const pill = h('button', { class: 'pill off', title: 'Netwerk / DMX-ingang', onclick: () => actions.showBottom('netwerk') }, h('span', { class: 'dot' }), h('span', { class: 'txt' }, 'Geen DMX'));

  el.append(
    h('div', { class: 'brand' }, h('div', { class: 'logo' }), h('span', {}, 'RigView')),
    menubar,
    h('div', { class: 'sep' }),
    docName,
    tb('save', 'Opslaan (⌘S)', actions.save), undoB, redoB,
    h('div', { class: 'sep' }),
    h('div', { class: 'seg' }, tools.select, tools.move, tools.rotate),
    h('div', { class: 'spacer' }),
    h('div', { class: 'seg mode-switch' }, modeB.stage, modeB.build),
    h('div', { class: 'spacer' }),
    search,
    accountButton(),
    pill,
    gear,
  );

  const refresh = () => {
    const s = state.doc.settings;
    docName.textContent = state.doc.name || 'Naamloos';
    docName.classList.toggle('dirty', state.dirty);
    Object.entries(tools).forEach(([k, b]) => b.classList.toggle('on', state.tool === k));
    modeB.stage.classList.toggle('on', s.viewMode !== 'build');
    modeB.build.classList.toggle('on', s.viewMode === 'build');
    undoB.disabled = !canUndo(); redoB.disabled = !canRedo();
  };
  ['doc', 'settings', 'dirty', 'changed', 'tool', 'file'].forEach((e) => on(e, refresh));
  refresh();

  const refreshPill = () => {
    const live = liveUniverses();
    const txt = pill.querySelector('.txt');
    pill.classList.remove('live', 'idle', 'off');
    if (!window.rigview) { pill.classList.add('off'); txt.textContent = 'Browser · geen DMX'; return; }
    if (live.length) {
      pill.classList.add('live');
      txt.textContent = `Live · U ${live.slice(0, 6).join(', ')}${live.length > 6 ? '…' : ''} · ${dmxStatus.artnetRate + dmxStatus.sacnRate} pk/s`;
    } else if (dmxStatus.artnet || dmxStatus.sacn) {
      pill.classList.add('idle');
      txt.textContent = `Wacht op ${[dmxStatus.artnet && 'Art-Net', dmxStatus.sacn && 'sACN'].filter(Boolean).join(' + ')}`;
    } else { pill.classList.add('off'); txt.textContent = 'DMX uit'; }
  };
  on('dmx-status', refreshPill);
  setInterval(refreshPill, 1000);
  refreshPill();
}
