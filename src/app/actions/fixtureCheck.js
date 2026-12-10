// RigView – Fixturecheck. Plak je lampenlijst (uit je mail, de rider of de Hog) en RigView kijkt per
// regel of de lamp er is, met de juiste mode (aantal kanalen), en of het profiel echt is of geschat (≈).
// Voorbeelden van regels:  "8x Ayra ERO 150BSW 17ch"  ·  "Martin MAC Quantum Profile Basic 19"  ·
// "Robe Pointe mode 1, 6 stuks"  ·  "Luma 1500SH - 37 kanalen"
import { h, modal, toast } from '../../ui/dom.js';
import { state } from '../../core/store.js';
import { loadFixtureCatalog, catalogTypes } from '../../io/catalog.js';
import { gsIndex, loadGsIndex } from '../../core/gdtfShareIndex.js';
import { hasGdtfShare } from '../../io/sources.js';

const norm = (s) => String(s || '').toLowerCase()
  .replace(/professional|lighting|lights?\b|ltd|gmbh|inc\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (s) => norm(s).split(' ').filter((t) => t.length > 0);
// "150bsw" ↔ "150 bsw": ook losse cijfer/letter-stukken
const splitAlnum = (ts) => ts.flatMap((t) => { const p = t.match(/\d+|[a-z]+/g) || [t]; return p.length > 1 ? [t, ...p] : [t]; });

// Eén regel uitpluizen: aantal, kanalen, mode-naam en de rest = merk + model
export function parseLine(line) {
  let s = ` ${line} `;
  let qty = null, ch = null;
  const q = /(?:^|\s)(\d{1,3})\s*(?:x|×|st(?:uks?)?\.?|pcs?)\s/i.exec(s) || /\s(?:x|×)\s*(\d{1,3})\s/i.exec(s) || /,\s*(\d{1,3})\s*(?:st|stuks|x)\b/i.exec(s);
  if (q) { qty = +q[1]; s = s.replace(q[0], ' '); }
  const c = /(\d{1,3})\s*(?:ch\b|ch\.|chan(?:nel)?s?|kan(?:alen|\.)?|kanaals?|-?kanaals)/i.exec(s);
  if (c) { ch = +c[1]; s = s.replace(c[0], ' '); }
  const mode = /\b(basic|standard|std|extended|ext|mode\s*\d+|compact|vector|shapes?)\b/i.exec(s)?.[1] || null;
  const words = s.replace(/\bmode\s*\d+\b/i, ' ').replace(/\b(basic|standard|std|extended|ext|compact)\b/ig, ' ').replace(/[-–,;:()]/g, ' ').trim();
  return { raw: line.trim(), qty, ch, mode, words };
}

const GENERIC = new Set(['robin', 'mac', 'led', 'spot', 'wash', 'beam', 'profile', 'par', 'moving', 'head', 'light', 'pro', 'mode', 'the', 'rgb', 'rgbw', 'mk', 'ii', 'iii']);
function score(qTok, cand) {
  const ct = new Set(splitAlnum(tokens(cand)));
  let hit = 0, w = 0, strong = 0;
  for (const t of qTok) {
    const wt = /\d/.test(t) ? 2 : GENERIC.has(t) ? 0.5 : 1;
    w += wt;
    if (ct.has(t)) { hit += wt; if (!/^\d+$/.test(t) && !GENERIC.has(t)) strong++; }
  }
  return w && strong ? hit / w : 0;
}

let manSet = null;
function knownMan(sources) {
  if (manSet) return manSet;
  manSet = new Map();
  for (const s of sources) for (const f of s.items) { const m = norm(f.manufacturer); if (m.length > 1) manSet.set(m, m); }
  for (const [a, b] of [['adj', 'american dj'], ['claypaky', 'clay paky'], ['clay paky', 'clay paky'], ['pro', 'prolights'], ['glp', 'german products']]) manSet.set(a, b);
  return manSet;
}

function bestMatches(words, sources) {
  const q = norm(words);
  // staat er een merk vooraan? Dan alleen lampen van dat merk
  let man = null;
  for (const [k, v] of knownMan(sources)) if ((q === k || q.startsWith(`${k} `)) && (!man || k.length > man.k.length)) man = { k, v };
  const rest = man ? q.slice(man.k.length).trim() : q;
  const qTok = splitAlnum(tokens(rest || q));
  const all = [];
  for (const s of sources) for (const f of s.items) {
    if (man) { const fm = norm(f.manufacturer); if (fm !== man.k && fm !== man.v && !fm.startsWith(man.k) && !man.k.startsWith(fm || '§')) continue; }
    const name = `${f.manufacturer || ''} ${f.name || f.fixture || ''}`;
    const sc = score(qTok, man ? (f.name || f.fixture || '') : name);
    if (sc >= 0.45) {
      // precies = alle woorden van je regel staan in de naam én de naam heeft geen ander typenummer
      const ct = new Set(splitAlnum(tokens(name)));
      const qs = new Set(qTok);
      const exact = qTok.filter((t) => !GENERIC.has(t)).every((t) => ct.has(t)) && [...tokens(f.name || f.fixture || '')].filter((t) => /\d/.test(t)).every((t) => qs.has(t) || splitAlnum([t]).some((x) => qs.has(x) && /\d/.test(x)));
      all.push({ sc: sc + s.bonus + (exact ? 0.2 : 0), src: s.key, f, name, exact });
    }
  }
  return all.sort((a, b) => b.sc - a.sc).slice(0, 4);
}

const modeChannels = (m) => m.channels?.length ?? m.ch ?? m.dmxfootprint ?? null;

function judge(p, best) {
  if (!best) return { status: 'missing', text: 'Niet gevonden' };
  if (!best.exact) return { status: 'similar', text: 'Niet precies gevonden – dit lijkt erop, maar is waarschijnlijk een andere lamp' };
  const modes = best.src === 'gs' ? (best.f.modes || []).map((m) => ({ name: m.name || m, ch: m.dmxfootprint || null })) : (best.f.modes || []).map((m) => ({ name: m.name, ch: modeChannels(m) }));
  const approx = /≈/.test(best.f.name || '') || modes.every((m) => /≈/.test(m.name || ''));
  let mode = null;
  if (p.ch) mode = modes.find((m) => m.ch === p.ch && (!p.mode || new RegExp(p.mode, 'i').test(m.name))) || modes.find((m) => m.ch === p.ch);
  else if (p.mode) mode = modes.find((m) => new RegExp(p.mode, 'i').test(m.name));
  const list = modes.map((m) => `${m.name}${m.ch ? ` (${m.ch})` : ''}`).join(', ');
  if (p.ch && !mode) return { status: 'mode', text: `Geen mode met ${p.ch} kanalen. Wel: ${list || '—'}`, modes };
  const mApprox = mode && /≈/.test(mode.name);
  if (approx || mApprox) return { status: 'approx', text: `Gevonden${mode ? `: ${mode.name}` : ''} – profiel is geschat (≈), laat het nakijken`, mode, modes };
  if (!mode) return { status: 'nomode', text: `Gevonden${p.mode ? `, maar geen mode '${p.mode}'` : ''}. Welke mode? ${list}`, modes };
  return { status: 'ok', text: `Klopt: ${mode.name}${mode.ch ? ` · ${mode.ch} kanalen` : ''}`, mode, modes };
}

const SRC = { lib: 'Mijn bibliotheek', cat: 'Ingebouwd', gs: 'GDTF Share' };
const ICON = { ok: '✓', approx: '≈', nomode: '?', mode: '!', similar: '~', missing: '✗' };
const LABEL = { ok: 'Klopt', approx: 'Geschat profiel', nomode: 'Kies de mode', mode: 'Mode ontbreekt', similar: 'Andere lamp?', missing: 'Niet gevonden' };
const TODO = {
  ok: 'Niets doen – je kunt hem gebruiken.',
  approx: 'Laat het profiel nakijken (stuur naar Claude) of controleer de kanalen in Live DMX.',
  nomode: 'Zet het aantal kanalen erbij zoals op de Hog, bv. "17ch", en check opnieuw.',
  mode: 'Deze mode staat er niet in. Stuur de kanaallijst van de Hog naar Claude, of kies een mode die wel bestaat.',
  similar: 'Waarschijnlijk staat deze lamp er niet in. Stuur de regel naar Claude.',
  missing: 'Staat er niet in. Stuur de regel (en de kanaallijst van de Hog) naar Claude.',
};

export async function fixtureCheck() {
  const ta = h('textarea', { class: 'inp fc-input', rows: 12, placeholder: '8x Ayra ERO 150BSW 17ch\n6x Martin MAC Quantum Profile Basic\nLuma 1500SH 37 kanalen x4\nRobe Pointe mode 1, 12 stuks' });
  try { ta.value = localStorage.getItem('rv-fixturecheck') || ''; } catch (e) { /* geen opslag */ }
  const out = h('div', { class: 'fc-out' });
  let lastReport = '';

  const run = async () => {
    try { localStorage.setItem('rv-fixturecheck', ta.value); } catch (e) { /* */ }
    out.replaceChildren(h('div', { class: 'hint' }, 'Bezig met zoeken…'));
    const cat = await loadFixtureCatalog();
    let gs = gsIndex();
    if (!gs && hasGdtfShare()) gs = await loadGsIndex().catch(() => null);
    const libItems = [...state.types.values()].filter((t) => t.catalog || t.source).reduce((acc, t) => {
      const k = `${t.manufacturer}|${t.name.split('·')[0].trim()}`;
      let f = acc.get(k);
      if (!f) { f = { manufacturer: t.manufacturer || '', name: t.name.split('·')[0].trim(), modes: [] }; acc.set(k, f); }
      f.modes.push({ name: t.catalog?.mode || t.mode || t.name, channels: t.channels });
      return acc;
    }, new Map());
    const sources = [
      { key: 'lib', bonus: 0.06, items: [...libItems.values()] },
      { key: 'cat', bonus: 0.03, items: cat.fixtures },
      ...(gs ? [{ key: 'gs', bonus: 0, items: gs }] : []),
    ];
    const lines = ta.value.split(/\n+/).map((l) => l.trim()).filter((l) => l && !/^#/.test(l));
    if (!lines.length) { out.replaceChildren(h('div', { class: 'hint' }, 'Plak eerst je lijst.')); return; }
    const rows = [];
    let total = 0;
    const report = [];
    for (const line of lines) {
      const p = parseLine(line);
      const best = bestMatches(p.words, sources);
      // liefst een bron die de gevraagde mode heeft
      let pick = best[0] || null, j = judge(p, pick);
      for (const b of best.slice(1)) { if (j.status === 'ok') break; const j2 = judge(p, b); if (b.sc >= (best[0].sc - 0.25) && (j2.status === 'ok' || (j2.status === 'approx' && j.status !== 'approx'))) { pick = b; j = j2; } }
      if (p.qty) total += p.qty;
      report.push(`${ICON[j.status]} ${p.raw} → ${pick ? `${pick.name} [${SRC[pick.src]}]` : '—'}: ${j.text}`);
      const addBtn = pick && pick.src === 'cat' && j.mode ? h('button', { class: 'btn small', onclick: async () => {
        const { importCatalog } = await import('./importCatalog.js');
        await importCatalog(pick.f.id, { quiet: true });
        toast(`${pick.name} staat in Mijn bibliotheek`);
      } }, 'In bibliotheek') : null;
      rows.push(h('tr', { class: `fc-row ${j.status}` },
        h('td', {}, h('span', { class: `fc-pill ${j.status}` }, `${ICON[j.status]} ${LABEL[j.status]}`)),
        h('td', { class: 'fc-line' }, p.raw, p.qty ? h('div', { class: 'fc-sub' }, `${p.qty} stuks${p.ch ? ` · ${p.ch} kanalen` : ''}`) : p.ch ? h('div', { class: 'fc-sub' }, `${p.ch} kanalen`) : null),
        h('td', {}, pick ? h('div', {}, h('b', {}, pick.name), h('div', { class: 'fc-sub' }, `${SRC[pick.src]}${j.mode ? ` · mode ${j.mode.name}${j.mode.ch ? ` (${j.mode.ch} kan.)` : ''}` : ''}`)) : h('span', { class: 'fc-sub' }, '—'),
          j.status !== 'ok' && j.modes?.length ? h('div', { class: 'fc-sub' }, `Beschikbaar: ${j.modes.map((m) => `${m.name}${m.ch ? ` (${m.ch})` : ''}`).join(', ')}`) : null),
        h('td', { class: 'fc-todo' }, TODO[j.status], addBtn ? h('div', { style: { marginTop: '4px' } }, addBtn) : null)));
    }
    const cnt = (st) => rows.filter((r) => r.classList.contains(st)).length;
    lastReport = `Fixturecheck RigView\n${report.join('\n')}`;
    const chip = (st) => h('span', { class: `fc-pill ${st}` }, `${ICON[st]} ${cnt(st)} ${LABEL[st].toLowerCase()}`);
    const okAll = cnt('ok') === lines.length;
    out.replaceChildren(
      h('div', { class: `fc-head ${okAll ? 'good' : 'bad'}` },
        h('div', { class: 'fc-big' }, okAll ? `Alles klopt: ${lines.length} lampsoorten${total ? `, ${total} lampen` : ''}` : `${lines.length - cnt('ok')} van ${lines.length} regels hebben aandacht nodig`),
        h('div', { class: 'fc-chips' }, ...['ok', 'approx', 'nomode', 'mode', 'similar', 'missing'].filter((st) => cnt(st)).map(chip))),
      h('table', { class: 'fc-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Uitkomst'), h('th', {}, 'Jouw regel'), h('th', {}, 'Gevonden in RigView'), h('th', {}, 'Wat moet je doen'))),
        h('tbody', {}, ...rows)),
      !gs && hasGdtfShare() ? h('div', { class: 'hint' }, 'Tip: log in bij GDTF Share (rechtsboven), dan zoekt de check daar ook.') : null);
  };

  modal({
    title: 'Fixturecheck – staan al je lampen erin?',
    wide: true,
    body: h('div', { class: 'fc' },
      h('p', { class: 'hint' }, 'Eén lamp per regel, met het aantal kanalen zoals op de Hog (bv. 17ch). Aantal mag erbij (8x).'),
      ta, h('div', { class: 'tour-btns' }, h('button', { class: 'btn primary', onclick: run }, 'Controleren'),
        h('button', { class: 'btn', onclick: () => { if (!lastReport) return toast('Eerst controleren'); navigator.clipboard?.writeText(lastReport).then(() => toast('Resultaat gekopieerd – plak het in de chat')); } }, 'Resultaat kopiëren')),
      out),
    actions: [{ label: 'Sluiten' }],
  });
  if (ta.value.trim()) run();
}
