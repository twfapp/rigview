import { h, icon, clear } from './dom.js';
import { state, on, undo, redo, canUndo, canRedo, setSetting } from '../core/store.js';
import { dmxStatus, liveUniverses } from '../core/dmx.js';
import { openSettings } from './settings.js';
import { getPrefs, setPref } from '../core/prefs.js';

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
  const modeB = {
    stage: h('button', { class: 'tb', title: 'Stage: licht, haze en bundels (Tab wisselt)', onclick: () => setSetting('viewMode', 'stage') }, icon('bulb'), 'Stage'),
    build: h('button', { class: 'tb', title: 'Bouwen: droog beeld met maten (Tab wisselt)', onclick: () => setSetting('viewMode', 'build') }, icon('grid'), 'Bouwen'),
  };
  // Snelknoppen om panelen aan/uit te zetten (B = bibliotheek, I = eigenschappen, P = patch/onderpaneel)
  const sideOf = (k) => getPrefs().layout[k];
  const toggleSide = (k, def) => setPref(`layout.${k}`, sideOf(k) === 'hidden' ? def : 'hidden');
  const panelB = {
    lib: h('button', { class: 'tb', title: 'Bibliotheek & scène tonen/verbergen (B)', onclick: () => toggleSide('lib', 'left') }, icon('panelL'), 'Bibliotheek'),
    dock: h('button', { class: 'tb', title: 'Patch / Programmer / DMX tonen/verbergen (P)', onclick: () => setPref('layout.dock', getPrefs().layout.dock === 'hidden' ? 'bottom' : 'hidden') }, icon('panelB'), 'Patch'),
    props: h('button', { class: 'tb', title: 'Eigenschappen tonen/verbergen (I)', onclick: () => toggleSide('props', 'right') }, icon('panelR'), 'Eigenschappen'),
  };
  const refreshPanels = () => {
    const L = getPrefs().layout;
    panelB.lib.classList.toggle('on', L.lib !== 'hidden');
    panelB.props.classList.toggle('on', L.props !== 'hidden');
    panelB.dock.classList.toggle('on', L.dock !== 'hidden');
  };
  on('prefs', refreshPanels);
  setTimeout(refreshPanels);

  const gear = h('button', { class: 'tb', title: 'Instellingen (⌘,)', onclick: () => openSettings() }, icon('gear'), 'Instellingen');

  const pill = h('button', { class: 'pill off', title: 'Netwerk / DMX-ingang', onclick: () => actions.showBottom('netwerk') }, h('span', { class: 'dot' }), h('span', { class: 'txt' }, 'Geen DMX'));

  el.append(
    h('div', { class: 'brand' }, h('div', { class: 'logo' }), h('span', {}, 'RigView'), docName),
    h('div', { class: 'sep' }),
    tb('new', 'Nieuw (⌘N)', actions.newDoc), tb('open', 'Openen (⌘O)', actions.open), tb('save', 'Opslaan (⌘S)', actions.save),
    h('div', { class: 'sep' }), undoB, redoB,
    h('div', { class: 'sep' }),
    h('div', { class: 'seg' }, tools.select, tools.move, tools.rotate),
    h('div', { class: 'spacer' }),
    h('div', { class: 'seg mode-switch' }, modeB.stage, modeB.build),
    h('div', { class: 'spacer' }),
    h('div', { class: 'seg' }, panelB.lib, panelB.dock, panelB.props),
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
