import { h, icon, clear } from './dom.js';
import { state, on, undo, redo, canUndo, canRedo, setSetting } from '../core/store.js';
import { dmxStatus, liveUniverses } from '../core/dmx.js';
import { openSettings } from './settings.js';
import { getPrefs, setPref } from '../core/prefs.js';
import { contextMenu } from './dom.js';
import { panelList, panelWhere, showPanel, hidePanel } from './docks.js';
import { LAYOUT_PRESETS, applyPreset } from './layout.js';
import { VIEW_LAYOUTS } from '../three/multiView.js';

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
    stage: h('button', { class: 'tb', title: 'Stage: licht, haze en bundels (Tab wisselt)', onclick: () => setSetting('viewMode', 'stage') }, icon('bulb'), 'Stage'),
    build: h('button', { class: 'tb', title: 'Bouwen: droog beeld met maten (Tab wisselt)', onclick: () => setSetting('viewMode', 'build') }, icon('grid'), 'Bouwen'),
  };
  // Vensters-menu (zoals 'Window' in Capture): elk venster aan/uit + kant-en-klare indelingen
  const KEYS = { lib: 'B', props: 'I', patch: 'P', universe: 'U', scene: 'O' };
  const winMenu = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    contextMenu(r.left, r.bottom + 4, [
      ...panelList().map((p) => ({ label: p.title().replace(/ \(\d+\)$/, ''), key: KEYS[p.id], checked: panelWhere(p.id) !== 'hidden', onClick: () => (panelWhere(p.id) === 'hidden' ? showPanel(p.id) : hidePanel(p.id)) })),
      '-',
      { label: 'Indeling', items: Object.entries(LAYOUT_PRESETS).map(([k, p]) => ({ label: p.name, onClick: () => applyPreset(k) })) },
      { label: 'Aanzichten', items: Object.entries(VIEW_LAYOUTS).map(([k, n]) => ({ label: n, checked: String(getPrefs().views.layout) === k, onClick: () => setPref('views.layout', k) })) },
      '-',
      { label: 'Vensters instellen…', onClick: () => openSettings('vensters') },
    ], { title: 'Vensters' });
  };
  const winB = h('button', { class: 'tb', title: 'Vensters tonen/verbergen en indeling kiezen', onclick: winMenu }, icon('grid'), 'Vensters', h('span', { class: 'caret' }, '▾'));

  const gear = h('button', { class: 'tb', title: 'Instellingen (⌘,)', onclick: () => openSettings() }, icon('gear'), 'Instellingen');

  const pill = h('button', { class: 'pill off', title: 'Netwerk / DMX-ingang', onclick: () => actions.showBottom('netwerk') }, h('span', { class: 'dot' }), h('span', { class: 'txt' }, 'Geen DMX'));

  el.append(
    h('div', { class: 'brand' }, h('div', { class: 'logo' }), h('span', {}, 'RigView'), docName),
    h('div', { class: 'sep' }),
    tb('new', 'Nieuw (⌘N)', actions.newDoc), tb('open', 'Openen (⌘O)', actions.open), tb('save', 'Opslaan (⌘S)', actions.save),
    h('div', { class: 'sep' }), undoB, redoB,
    h('div', { class: 'sep' }),
    h('div', { class: 'seg' }, tools.select, tools.move, tools.rotate),
    h('div', { class: 'seg' }, measureB, aimB),
    h('div', { class: 'spacer' }),
    h('div', { class: 'seg mode-switch' }, modeB.stage, modeB.build),
    h('div', { class: 'spacer' }),
    winB,
    gear,
    pill,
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
    if (!window.rigview) { pill.classList.add('off'); txt.textContent = 'Browser-modus · geen netwerk'; return; }
    if (live.length) {
      pill.classList.add('live');
      txt.textContent = `Live · U ${live.slice(0, 6).join(', ')}${live.length > 6 ? '…' : ''} · ${dmxStatus.artnetRate + dmxStatus.sacnRate} pk/s`;
    } else if (dmxStatus.artnet || dmxStatus.sacn) {
      pill.classList.add('idle');
      txt.textContent = `Wacht op ${[dmxStatus.artnet && 'Art-Net', dmxStatus.sacn && 'sACN'].filter(Boolean).join(' + ')}`;
    } else { pill.classList.add('off'); txt.textContent = 'DMX-ingang uit'; }
  };
  on('dmx-status', refreshPill);
  setInterval(refreshPill, 1000);
  refreshPill();
}
