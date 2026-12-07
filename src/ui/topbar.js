import { h, icon, clear } from './dom.js';
import { state, on, undo, redo, canUndo, canRedo, setSetting } from '../core/store.js';
import { dmxStatus, liveUniverses } from '../core/dmx.js';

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
  const snapB = tb('magnet', 'Uitlijnen op raster (S)', () => setSetting('snap', !state.doc.settings.snap));
  const labelB = tb('label', 'Fixture-labels (L)', () => setSetting('labels', !state.doc.settings.labels));
  const designB = h('button', { class: 'tb', title: 'Ontwerplicht: fixtures zonder live DMX tonen hun previewstand', onclick: () => setSetting('designLight', !state.doc.settings.designLight) }, icon('bulb'), 'Ontwerplicht');

  const haze = h('input', { type: 'range', min: 0, max: 1, step: 0.01, oninput: (e) => setSetting('haze', +e.target.value) });
  const ambient = h('input', { type: 'range', min: 0, max: 0.5, step: 0.005, oninput: (e) => setSetting('ambient', +e.target.value) });
  const quality = h('select', { class: 'inp', style: { width: '110px', height: '26px' }, onchange: (e) => setSetting('quality', e.target.value) },
    h('option', { value: 'low' }, 'Snel'), h('option', { value: 'medium' }, 'Gemiddeld'), h('option', { value: 'high' }, 'Mooi'));

  const pill = h('button', { class: 'pill off', title: 'Netwerk / DMX-ingang', onclick: () => actions.showBottom('netwerk') }, h('span', { class: 'dot' }), h('span', { class: 'txt' }, 'Geen DMX'));

  el.append(
    h('div', { class: 'brand' }, h('div', { class: 'logo' }), h('span', {}, 'RigView'), docName),
    h('div', { class: 'sep' }),
    tb('new', 'Nieuw (⌘N)', actions.newDoc), tb('open', 'Openen (⌘O)', actions.open), tb('save', 'Opslaan (⌘S)', actions.save),
    h('div', { class: 'sep' }), undoB, redoB,
    h('div', { class: 'sep' }),
    h('div', { class: 'seg' }, tools.select, tools.move, tools.rotate), snapB, labelB,
    h('div', { class: 'spacer' }),
    designB,
    h('label', { class: 'mini', title: 'Hoeveel haze/rook er in de lucht hangt' }, 'Haze', haze),
    h('label', { class: 'mini', title: 'Werklicht in de zaal' }, 'Werklicht', ambient),
    quality,
    h('div', { class: 'sep' }),
    pill,
  );

  const refresh = () => {
    const s = state.doc.settings;
    docName.textContent = state.doc.name || 'Naamloos';
    docName.classList.toggle('dirty', state.dirty);
    Object.entries(tools).forEach(([k, b]) => b.classList.toggle('on', state.tool === k));
    snapB.classList.toggle('on', !!s.snap);
    labelB.classList.toggle('on', !!s.labels);
    designB.classList.toggle('on', !!s.designLight);
    haze.value = s.haze; ambient.value = s.ambient; quality.value = s.quality;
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
