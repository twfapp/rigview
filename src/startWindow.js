// RigView – beginvenster (eigen klein venster in de Mac-app). Kiest een show en geeft de keuze
// door aan het grote venster (main.cjs 'start:choose' → renderer 'start:choice' → startScreen.runChoice).
import { h, icon } from './ui/dom.js';

const api = window.rigview;
const choose = (c) => api.startChoose(c);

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

const big = (ic, title, sub, fn, primary) => h('button', { class: `st-act${primary ? ' primary' : ''}`, onclick: fn },
  h('span', { class: 'st-ic' }, icon(ic)), h('span', { class: 'st-tx' }, h('b', {}, title), sub ? h('span', {}, sub) : null));

async function init() {
  const info = (await api.startInfo().catch(() => null)) || {};
  const list = h('div', { class: 'st-list' }, h('div', { class: 'hint' }, 'Shows zoeken…'));
  const ver = h('span', { class: 'st-ver hint' }, info.version ? `versie ${info.version}` : '');
  document.body.append(h('div', { class: 'start-screen' },
    h('div', { class: 'st-card' },
      h('div', { class: 'st-head' }, h('div', { class: 'brand' }, h('div', { class: 'logo' }), h('span', {}, 'RigView')), ver),
      h('div', { class: 'st-body' },
        h('div', { class: 'st-left' }, h('h4', {}, 'Kies je show'), list),
        h('div', { class: 'st-right' },
          info.name ? big('eye', info.mainOpen ? 'Terug naar je show' : 'Verder waar je was', info.name, () => choose({ kind: 'continue' }), true) : null,
          big('open', 'Show openen…', 'Een .rigview-bestand kiezen', () => choose({ kind: 'open' })),
          big('new', 'Nieuwe lege show', 'Alleen een zaalvloer', () => choose({ kind: 'new' })),
          big('stage', 'Demo-theater', 'Toneel, cyclorama, FOH-brug en drie trekken', () => choose({ kind: 'demo' })))))));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') choose({ kind: 'continue' }); });

  let shows = [];
  try { shows = await api.showsList(); } catch (e) { shows = []; }
  list.innerHTML = '';
  if (!shows.length) { list.append(h('div', { class: 'st-empty' }, 'Nog geen shows gevonden. Open een show of begin een nieuwe; opgeslagen shows komen hier vanzelf te staan.')); return; }
  shows.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  for (const s of shows) {
    const isCur = info.path && s.path === info.path;
    const row = h('button', { class: `st-show${s.exists ? '' : ' gone'}${isCur ? ' cur' : ''}`, title: s.path,
      onclick: () => { if (s.exists) choose(isCur ? { kind: 'continue' } : { kind: 'show', path: s.path }); } },
      h('span', { class: 'st-ic' }, icon('stage')),
      h('span', { class: 'st-tx' }, h('b', {}, s.name), h('span', {}, s.exists ? `${s.folder}` : 'bestand niet meer gevonden')),
      h('span', { class: 'st-when' }, isCur ? 'open' : when(s.mtime)),
      s.recent ? h('span', { class: 'st-x', title: 'Uit de lijst halen', onclick: async (e) => { e.stopPropagation(); await api.showsForget(s.path); row.remove(); } }, '✕') : null);
    list.append(row);
  }
}
init();
