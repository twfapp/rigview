// Kleine DOM-helpers
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const ICONS = {
  new: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  open: '<path d="M3 7h6l2 2h10v10H3z"/>',
  save: '<path d="M5 3h12l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  select: '<path d="M5 3l14 8-6 2-2 6z"/>',
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z"/><path d="M6 7h4M14 7h4"/>',
  label: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7c1.6 0 3-.4 4.3-1"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  focus: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>',
  network: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="4"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  chevd: '<path d="m6 9 6 6 6-6"/>',
  grid: '<path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  panelL: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panelR: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  panelB: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>',
  ruler: '<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>',
  // bibliotheek-iconen
  'moving-spot': '<rect x="7" y="18" width="10" height="3" rx="1"/><path d="M8 18V9M16 18V9"/><rect x="9" y="5" width="6" height="9" rx="2"/><path d="M10 5l-1-2h6l-1 2"/>',
  'moving-wash': '<rect x="7" y="18" width="10" height="3" rx="1"/><path d="M8 18V10M16 18V10"/><circle cx="12" cy="9" r="4.5"/>',
  'moving-beam': '<rect x="7" y="18" width="10" height="3" rx="1"/><path d="M8 18V9M16 18V9"/><rect x="10" y="4" width="4" height="10" rx="1.5"/>',
  par: '<path d="M8 5h8l1 12H7z"/><path d="M6 11h-2M20 11h-2M12 17v3"/>',
  'led-par': '<rect x="6" y="7" width="12" height="9" rx="2"/><circle cx="9.5" cy="11.5" r="1"/><circle cx="14.5" cy="11.5" r="1"/><path d="M12 16v4"/>',
  profile: '<path d="M3 10h11v4H3zM14 9h4l3 1v4l-3 1h-4z"/><path d="M8 14v5"/>',
  fresnel: '<rect x="5" y="6" width="11" height="11" rx="2"/><path d="M16 8l4-1v9l-4-1"/>',
  'led-bar': '<rect x="2" y="9" width="20" height="5" rx="1"/><path d="M5 11.5h.01M9 11.5h.01M13 11.5h.01M17 11.5h.01"/>',
  blinder: '<rect x="3" y="7" width="18" height="9" rx="1.5"/><circle cx="8" cy="11.5" r="2.5"/><circle cx="16" cy="11.5" r="2.5"/>',
  strobe: '<rect x="3" y="8" width="18" height="8" rx="1.5"/><path d="M11 9l-2 3h4l-2 3"/>',
  truss: '<path d="M2 8h20M2 16h20M4 8l4 8 4-8 4 8 4-8"/>',
  truss3: '<path d="M2 16h20M12 6h0M2 16l10-10 10 10M6 16l6-10 6 10"/>',
  pipe: '<path d="M2 12h20"/><path d="M7 12v6M17 12v6"/>',
  stage: '<path d="M2 10l4-4h12l4 4v6H2z"/><path d="M2 10h20"/>',
  box: '<path d="M12 3 3 8v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  wall: '<rect x="3" y="4" width="18" height="16"/><path d="M3 20l18 0"/>',
  screen: '<rect x="3" y="5" width="18" height="11" rx="1"/><path d="M9 20h6M12 16v4"/>',
  person: '<circle cx="12" cy="5" r="2.5"/><path d="M8 21v-7l-2-1 2-5h8l2 5-2 1v7M12 14v7"/>',
  piano: '<path d="M4 4v12h9c0-5 7-3 7-8 0-2-1-4-3-4z"/><path d="M4 16v4h9v-4M7 16v4M10 16v4"/>',
  guitar: '<path d="M20 3l-8 8"/><path d="M12.5 9.5c-1.5-1.5-4-1-4.5 1-.3 1-1 1.3-2 1.5-3 .6-3.5 4.5-1.5 6.5s6 1.5 6.5-1.5c.2-1 .5-1.7 1.5-2 2-.5 2.5-3 1-4.5z"/><circle cx="9" cy="15" r="1.2"/>',
  mic: '<rect x="9" y="3" width="6" height="10" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/>',
  speaker: '<rect x="6" y="3" width="12" height="18" rx="1.5"/><circle cx="12" cy="14" r="3.5"/><circle cx="12" cy="7" r="1.3"/>',
  seating: '<path d="M7 4v9h10V4M5 13h14M7 13v7M17 13v7"/>',
  prop: '<path d="M9 18V5l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
  floor: '<path d="M2 18l5-9h10l5 9z"/>',
  fixture: '<circle cx="12" cy="12" r="5"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `svgi ${cls}`;
  span.style.display = 'inline-flex';
  span.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name] || ICONS.fixture}</svg>`;
  return span;
}

// Numeriek invoerveld met sleep-om-te-wijzigen op het as-label
export function numInput({ value, onChange, step = 0.01, min = -Infinity, max = Infinity, axis, unit, decimals = 2, onInput }) {
  const inp = h('input', { type: 'text', value: fmt(value, decimals) });
  const wrap = h('div', { class: 'num' });
  if (axis) {
    const ax = h('div', { class: `ax ${axis.toLowerCase()}` }, axis);
    let sx = 0, sv = 0, dragging = false;
    ax.addEventListener('pointerdown', (e) => { dragging = true; sx = e.clientX; sv = parse(inp.value) || 0; ax.setPointerCapture(e.pointerId); });
    ax.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const mul = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      const v = clamp(sv + (e.clientX - sx) * step * mul, min, max);
      inp.value = fmt(v, decimals);
      onInput ? onInput(v) : null;
    });
    ax.addEventListener('pointerup', () => { if (!dragging) return; dragging = false; onChange(clamp(parse(inp.value), min, max)); });
    wrap.append(ax);
  }
  wrap.append(inp);
  if (unit) wrap.append(h('span', { class: 'unit' }, unit));
  const commit = () => {
    let v = parse(inp.value);
    if (Number.isNaN(v)) { inp.value = fmt(value, decimals); return; }
    v = clamp(v, min, max);
    inp.value = fmt(v, decimals);
    onChange(v);
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { inp.blur(); }
    if (e.key === 'Escape') { inp.value = fmt(value, decimals); inp.blur(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1) * 10;
      inp.value = fmt(clamp((parse(inp.value) || 0) + d, min, max), decimals);
      commit();
    }
    e.stopPropagation();
  });
  inp.addEventListener('change', commit);
  wrap.setValue = (v) => { if (document.activeElement !== inp) inp.value = fmt(v, decimals); };
  return wrap;
}

function parse(s) {
  s = String(s).replace(',', '.').trim();
  // eenvoudige rekensommen toestaan: "2+0.5" of "12/4"
  if (/^[-+*/.\d\s()]+$/.test(s)) { try { return calc(s); } catch (e) { return NaN; } }
  return Number(s);
}

// Kleine rekenmachine (+ - * / en haakjes) zonder eval
function calc(src) {
  const t = src.replace(/\s+/g, '').match(/\d*\.?\d+|[-+*/()]/g) || [];
  let i = 0;
  const peek = () => t[i];
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const o = t[i++]; const r = term(); v = o === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = fac(); while (peek() === '*' || peek() === '/') { const o = t[i++]; const r = fac(); v = o === '*' ? v * r : v / r; } return v; };
  const fac = () => {
    const c = t[i++];
    if (c === '-') return -fac();
    if (c === '+') return fac();
    if (c === '(') { const v = expr(); i++; return v; }
    const n = Number(c);
    if (Number.isNaN(n)) throw new Error('bad');
    return n;
  };
  const v = expr();
  if (i < t.length) throw new Error('bad');
  return v;
}
function fmt(v, d) { return v == null || Number.isNaN(v) ? '' : (+(+v).toFixed(d)).toString(); }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function row(label, ...control) { return h('div', { class: 'row' }, h('label', {}, label), h('div', {}, ...control)); }

let toastTimer;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function modal({ title, body, actions = [], wide = false, onClose }) {
  const root = document.getElementById('modal-root');
  const close = () => { bg.remove(); onClose && onClose(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const foot = h('footer', {}, ...actions.map((a) => h('button', { class: `btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}`, onclick: () => { if (a.onClick?.() !== false) close(); } }, a.label)));
  const m = h('div', { class: `modal ${wide ? 'wide' : ''}` },
    h('header', {}, title, h('button', { class: 'icon-btn', onclick: close, html: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>' })),
    h('div', { class: 'body' }, body),
    actions.length ? foot : null);
  const bg = h('div', { class: 'modal-bg', onmousedown: (e) => { if (e.target === bg) close(); } }, m);
  root.append(bg);
  document.addEventListener('keydown', key);
  setTimeout(() => m.querySelector('input:not([type=checkbox]):not([type=color])')?.focus(), 30);
  return { close, el: m };
}

// Rechtsklikmenu. items: '-' (lijn), { label, key, onClick, disabled, checked, items: [...submenu], danger }
export function contextMenu(x, y, items, { title } = {}) {
  document.querySelectorAll('.ctx').forEach((c) => c.remove());
  const close = () => { document.querySelectorAll('.ctx').forEach((c) => c.remove()); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', esc, true); };
  const build = (list, isSub) => {
    const m = h('div', { class: `ctx${isSub ? ' sub' : ''}` });
    if (title && !isSub) m.append(h('div', { class: 'ctx-title' }, title));
    let openSub = null;
    for (const it of list.filter(Boolean)) {
      if (it === '-') { m.append(h('hr')); continue; }
      const b = h('button', { class: `${it.disabled ? 'dis' : ''} ${it.danger ? 'danger' : ''} ${it.items ? 'has-sub' : ''}`, disabled: !!it.disabled },
        h('span', { class: 'ck' }, it.checked ? '✓' : ''),
        h('span', { class: 'lb' }, it.label),
        it.items ? h('span', { class: 'k' }, '▸') : (it.key ? h('span', { class: 'k' }, it.key) : null));
      if (it.items) {
        b.addEventListener('mouseenter', () => {
          if (openSub) openSub.remove();
          openSub = build(it.items, true);
          document.body.append(openSub);
          const r = b.getBoundingClientRect(), sr = openSub.getBoundingClientRect();
          openSub.style.left = (r.right + sr.width > innerWidth - 8 ? r.left - sr.width : r.right) + 'px';
          openSub.style.top = Math.min(r.top - 4, innerHeight - sr.height - 8) + 'px';
        });
      } else {
        b.addEventListener('mouseenter', () => { if (openSub) { openSub.remove(); openSub = null; } });
        b.addEventListener('click', () => { if (it.disabled) return; close(); it.onClick?.(); });
      }
      m.append(b);
    }
    return m;
  };
  const m = build(items, false);
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 8)) + 'px';
  const off = (e) => { if (!e.target.closest?.('.ctx')) close(); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', esc, true); });
  return m;
}
