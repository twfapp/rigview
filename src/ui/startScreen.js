// RigView – beginscherm: kies je show (recent, uit Documenten/Bureaublad, openen, nieuw).
// Verschijnt bij het opstarten en via Bestand → Beginscherm.
import { h, icon } from './dom.js';
import { state, loadDoc } from '../core/store.js';
import { openDoc, loadText, isElectron } from '../io/files.js';
import { confirmDiscard, afterLoad } from '../app/document.js';
import { theaterDoc, blankDoc, DEMO_SPOT_CATALOG } from '../core/templates.js';
import { ctx } from '../app/context.js';

let el = null;

function when(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  const t = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  if (days === 0) return `vandaag ${t}`;
  if (days === 1) return `gisteren ${t}`;
  if (days < 7) return `${days} dagen geleden`;
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export function closeStart() {
  if (!el) return;
  el.remove(); el = null;
  document.removeEventListener('keydown', onKey, true);
}
function onKey(e) { if (e.key === 'Escape' && el) { e.stopPropagation(); closeStart(); } }

// Klaar met kiezen: scherm weg en de show in beeld (een geopend bestand houdt zijn pad)
function done(opened = false) {
  closeStart();
  if (!opened) { afterLoad(); return; }
  setTimeout(() => ctx.viewport.frameObjects(), 50);
}

// Keuze uit het aparte beginvenster (Mac-app) uitvoeren in het grote venster
export async function runChoice(c) {
  if (!c || c.kind === 'continue') return;
  const pick = async (fn) => { if (!(await confirmDiscard())) return; await fn(); };
  if (c.kind === 'show') {
    if (state.filePath === c.path) return;
    return pick(async () => { const r = await window.rigview.showsOpen(c.path); if (r && loadText(r.text, r.path)) done(true); });
  }
  if (c.kind === 'open') return pick(async () => { if (await openDoc()) done(true); });
  if (c.kind === 'new') return pick(() => { loadDoc(blankDoc()); done(); });
  if (c.kind === 'demo') return pick(async () => {
    try { const { importCatalog } = await import('../app/actions/importCatalog.js'); await importCatalog(DEMO_SPOT_CATALOG, { quiet: true }); } catch (e) { /* dan generiek */ }
    loadDoc(theaterDoc()); done();
  });
}

export async function showStart({ restored = false } = {}) {
  // in de Mac-app: eigen klein venster
  if (isElectron && window.rigview.openStart) { window.rigview.openStart(); return; }
  closeStart();
  const list = h('div', { class: 'st-list' }, h('div', { class: 'hint' }, 'Shows zoeken…'));
  const cur = state.doc?.name;
  const curPath = state.filePath;

  const big = (ic, title, sub, fn, primary) => h('button', { class: `st-act${primary ? ' primary' : ''}`, onclick: fn },
    h('span', { class: 'st-ic' }, icon(ic)), h('span', { class: 'st-tx' }, h('b', {}, title), sub ? h('span', {}, sub) : null));

  const pick = async (fn) => { if (!(await confirmDiscard())) return; await fn(); };

  el = h('div', { class: 'start-screen' },
    h('div', { class: 'st-card' },
      h('div', { class: 'st-head' },
        h('div', { class: 'brand' }, h('div', { class: 'logo' }), h('span', {}, 'RigView')),
        h('span', { class: 'st-ver hint' }, ''),
        h('button', { class: 'btn sm st-close', title: 'Sluiten (Esc)', onclick: closeStart }, '✕')),
      h('div', { class: 'st-body' },
        h('div', { class: 'st-left' },
          h('h4', {}, 'Kies je show'),
          list),
        h('div', { class: 'st-right' },
          restored && cur ? big('eye', 'Verder waar je was', cur, () => closeStart(), true) : null,
          big('open', 'Show openen…', 'Een .rigview-bestand kiezen', () => pick(async () => { if (await openDoc()) done(true); })),
          big('new', 'Nieuwe lege show', 'Alleen een zaalvloer', () => pick(() => { loadDoc(blankDoc()); done(); })),
          big('stage', 'Demo-theater', 'Toneel, cyclorama, FOH-brug en drie trekken', () => pick(async () => {
            try { const { importCatalog } = await import('../app/actions/importCatalog.js'); await importCatalog(DEMO_SPOT_CATALOG, { quiet: true }); } catch (e) { /* dan generiek */ }
            loadDoc(theaterDoc()); done();
          }))))));
  document.body.append(el);
  document.addEventListener('keydown', onKey, true);
  if (isElectron) window.rigview.version?.().then((v) => { const s = el?.querySelector('.st-ver'); if (s) s.textContent = `versie ${v}`; });

  // lijst met shows
  let shows = [];
  try { if (isElectron && window.rigview.showsList) shows = await window.rigview.showsList(); } catch (e) { shows = []; }
  if (!el) return;
  list.innerHTML = '';
  if (!shows.length) {
    list.append(h('div', { class: 'st-empty' }, isElectron
      ? 'Nog geen shows gevonden. Open een show of begin een nieuwe; opgeslagen shows komen hier vanzelf te staan.'
      : 'In de browser is er geen lijst met shows. Kies “Show openen…”.'));
    return;
  }
  shows.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  for (const s of shows) {
    const isCur = curPath && s.path === curPath;
    const row = h('button', { class: `st-show${s.exists ? '' : ' gone'}${isCur ? ' cur' : ''}`, title: s.path,
      onclick: () => {
        if (!s.exists) return;
        if (isCur) { closeStart(); return; }
        pick(async () => { const r = await window.rigview.showsOpen(s.path); if (r && loadText(r.text, r.path)) done(true); });
      } },
      h('span', { class: 'st-ic' }, icon('stage')),
      h('span', { class: 'st-tx' }, h('b', {}, s.name), h('span', {}, s.exists ? `${s.folder}` : 'bestand niet meer gevonden')),
      h('span', { class: 'st-when' }, isCur ? 'open' : when(s.mtime)),
      s.recent ? h('span', { class: 'st-x', title: 'Uit de lijst halen', onclick: async (e) => { e.stopPropagation(); await window.rigview.showsForget(s.path); row.remove(); } }, '✕') : null);
    list.append(row);
  }
}
