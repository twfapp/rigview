// RigView – echte 3D-modellen voor lampen uit de ingebouwde bibliotheek.
// Een lamp uit de bibliotheek heeft de juiste DMX-modes maar een nagebouwd model. Als dezelfde lamp
// in GDTF Share staat, halen we daar alleen het 3D-model (+ geometrieboom) van op en hangen dat aan
// alle modes van die lamp in Mijn bibliotheek. De kanaalindeling blijft dus precies hetzelfde.
import { state, rebuildTypes, emit, getType, fixtures } from '../../core/store.js';
import { loadLibrary, addToLibrary } from '../../core/userLibrary.js';
import { gsIndex, loadGsIndex } from '../../core/gdtfShareIndex.js';
import { gsDownload, hasGdtfShare } from '../../io/sources.js';
import { parseGdtf } from '../../io/gdtf.js';
import { storeModels } from '../../three/gdtfModels.js';
import { toast } from '../../ui/dom.js';

const key = (s) => String(s || '').replace(/\([^)]*\)/g, ' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(lighting|professional|pro lights|lights?|led|moving head|fixture)\b/g, (m) => (m === 'pro lights' ? 'prolights' : ''))
  .replace(/[^a-z0-9]/g, '');
const MAN = { adj: 'americandj', elationprofessional: 'elation', robelighting: 'robe', claypaky: 'claypaky', martinprofessional: 'martin', germanlightproducts: 'glp', prolights: 'prolights' };
const manKey = (m) => { const k = key(m); return MAN[k] || k; };

const busy = new Set();      // catalogus-ids die nu bezig zijn
const noMatch = new Set();   // catalogus-ids zonder GDTF-model (deze sessie niet opnieuw proberen)

// Echte gobo-afbeeldingen/kleuren van de fabrikant in de wielen van een type zetten, op slotnummer:
// 'Gobo 3', 'Gobo 3 blackout', 'Gobo 3 shake' → 3e gobo van het 1e wiel; 'Fixed gobo 2' → 2e van het 2e wiel.
export function applySlots(t) {
  const sl = t.gdtfSlots;
  if (!sl) return t;
  const o = { ...t };
  // Per wiel: nummer in de naam ('Gobo 3', 'Gobo 3 shake', 'Fixed gobo 2') → dat slot; anders op volgorde
  // (n-de gewone gobo = n-de slot; shake/blackout-varianten met dezelfde naam krijgen hetzelfde plaatje).
  const SKIP = /^(open|empty|no ?gobo|white|rotation|wheel|spin|stop|forward|reverse|cw|ccw|rainbow|scroll|random)\b|rotation|spin|scroll/i;
  const VAR = /\s*(shake|blackout|with blackout|w\/? ?bo|scroll|bounce)\b.*$/i;
  const fill = (list, wheel) => {
    if (!list || !wheel?.length) return list;
    const byBase = new Map(); let n = 0;
    const numbered = list.some((e) => /gobo\s*\d+|^\s*\d+\s*$/i.test(e.name || ''));
    return list.map((e) => {
      const name = String(e.name || '');
      if (e.img === null && /^open/i.test(name)) return e;
      if (SKIP.test(name) && !/gobo\s*\d/i.test(name)) return e;
      const base = name.replace(VAR, '').trim().toLowerCase();
      let s = null;
      const m = /gobo\s*(\d+)/i.exec(name) || /^\s*(\d+)\s*$/.exec(name);
      if (numbered && m) s = wheel[+m[1] - 1];
      else if (byBase.has(base)) s = byBase.get(base);
      else if (!VAR.test(name)) { s = wheel[n++]; byBase.set(base, s); }
      return s?.img ? { ...e, img: s.img, slotName: s.name } : e;
    });
  };
  o.gobo = fill(t.gobo, sl.gobo?.[0]);
  o.gobo2 = fill(t.gobo2, sl.gobo?.[1]);
  const col = sl.color?.[0];
  if (t.wheel && col?.length) {
    let n = 0; const byBase = new Map();
    o.wheel = t.wheel.map((e) => {
      const name = String(e.name || '');
      if (/^(open|white)\b/i.test(name) || /rotation|spin|scroll|rainbow|bounce|blackout|random/i.test(name)) return e;
      const m = /colou?r\s*(\d+)/i.exec(name);
      const base = name.toLowerCase();
      const s = m ? col[+m[1] - 1] : byBase.get(base) || col[n++];
      byBase.set(base, s);
      return s?.color ? { ...e, color: s.color, name: m && s.name ? `${name} · ${s.name}` : name } : e;
    });
  }
  return o;
}

export const modelBase = (t) => String(t?.name || '').split(' · ')[0];

// Staat er al een echt model aan dit type?
export const hasRealModel = (t) => !!t?.gdtfTree;

// Zoek dezelfde lamp in de GDTF Share-lijst
export function findGdtfMatch(t) {
  const list = gsIndex();
  if (!list || !t) return null;
  const m = manKey(t.manufacturer), n = key(modelBase(t));
  if (!n) return null;
  const same = list.filter((f) => manKey(f.manufacturer) === m);
  return same.find((f) => key(f.fixture) === n)
    || same.find((f) => key(f.fixture).replace(/v\d+$/, '') === n || n.replace(/v\d+$/, '') === key(f.fixture))
    || null;
}

// status voor de UI: 'ok' | 'busy' | 'available' | 'none' | 'login' | 'unsupported'
export function realModelStatus(t) {
  if (!t) return 'none';
  if (hasRealModel(t)) return 'ok';
  if (!t.catalog) return 'unsupported';
  if (busy.has(t.catalog.id)) return 'busy';
  if (!hasGdtfShare()) return 'unsupported';
  if (!gsIndex()) return 'login';
  if (noMatch.has(t.catalog.id)) return 'none';
  return findGdtfMatch(t) ? 'available' : 'none';
}

// Haal het echte model op voor het type (en alle andere modes van dezelfde lamp)
export async function fetchRealModel(typeId, { quiet = false, wheelsOnly = false } = {}) {
  const t = getType(typeId);
  if (!t || !t.catalog || (hasRealModel(t) && !wheelsOnly)) return false;
  const cid = t.catalog.id;
  if (busy.has(cid) || noMatch.has(cid)) return false;
  if (!gsIndex()) await loadGsIndex();
  const match = findGdtfMatch(t);
  if (!match) { noMatch.add(cid); if (!quiet) toast(`Geen GDTF-model gevonden voor ${modelBase(t)}`); emit('library'); return false; }
  busy.add(cid); emit('real-model', cid);
  try {
    if (!quiet) toast(`Echt 3D-model van ${modelBase(t)} ophalen…`, 1800);
    const data = await gsDownload(match.rid);
    const parsed = parseGdtf(data, `${match.manufacturer} ${match.fixture}.gdtf`);
    const withTree = parsed.find((p) => p.gdtfTree);
    const lib = loadLibrary().filter((x) => x.catalog?.id === cid);
    // Kleur-/gobowielen en prisma van de fabrikant overnemen voor de mode met dezelfde kanalen
    // (echte gobo-afbeeldingen, juiste DMX-waarden). DMX-indeling blijft zoals hij was.
    const slots = parsed.wheelSlots;
    const { loadFixtureCatalog, catalogTypes } = await import('../../io/catalog.js');
    const entry = (await loadFixtureCatalog()).byId.get(cid);
    const freshModes = entry ? catalogTypes(entry) : [];
    const wheelsFor = (x) => {
      // handgemaakt exact profiel: DMX-bereiken uit RigView houden, alleen de echte afbeeldingen/kleuren van de fabrikant erin
      const f = freshModes.find((m) => m.exact && (m.id === x.id || m.catalog?.mode === x.catalog?.mode));
      if (f && slots) {
        const o = { exact: true, gdtfSlots: slots };
        for (const k of ['wheel', 'gobo', 'gobo2', 'prismMap', 'goboRotMode', 'prismSpin', 'goboRotMap', 'prismRotMap', 'goboRotFnMap', 'shutterMap', 'frostFrom']) o[k] = f[k];
        const a = applySlots(o);
        return { wheel: a.wheel, gobo: a.gobo, gobo2: a.gobo2, ...Object.fromEntries(Object.entries(o).filter(([k]) => !['wheel', 'gobo', 'gobo2'].includes(k))) };
      }
      const n = x.channels.length;
      let best = null, bs = 0;
      for (const p of parsed) {
        if (p.channels.length !== n) continue;
        let same = 0; for (let i = 0; i < n; i++) if (p.channels[i].attr === x.channels[i].attr) same++;
        const sc = same / n; if (sc > bs) { bs = sc; best = p; }
      }
      if (!best || bs < 0.7) return slots ? applySlots({ ...x, gdtfSlots: slots }) : {};
      const o = {};
      for (const k of ['wheel', 'wheel2', 'gobo', 'gobo2', 'prismMap']) if (best[k]?.length) o[k] = best[k];
      if (slots) o.gdtfSlots = slots;
      return o;
    };
    if (!withTree) {
      const upd0 = lib.map((x) => ({ ...x, ...wheelsFor(x), gdtfWheels: true }));
      if (upd0.length) { addToLibrary(upd0); rebuildTypes(); emit('doc', { reason: 'types' }); }
      noMatch.add(cid); if (!quiet) toast(`${match.fixture} heeft in GDTF Share geen 3D-model (gobo's en kleuren wel bijgewerkt)`); return false;
    }
    storeModels(parsed.modelFiles);
    // alle modes van deze lamp in Mijn bibliotheek bijwerken (DMX blijft zoals het was)
    const ph = withTree.physical || {};
    const upd = lib.map((x) => ({
      ...x,
      ...wheelsFor(x),
      gdtfWheels: true,
      ...(x.panTime == null && withTree.panTime ? { panTime: withTree.panTime } : {}),
      ...(x.tiltTime == null && withTree.tiltTime ? { tiltTime: withTree.tiltTime } : {}),
      gdtfTree: withTree.gdtfTree,
      realModel: { rid: match.rid, name: `${match.manufacturer} ${match.fixture}` },
      physical: { ...ph, ...x.physical },
    }));
    if (!upd.length) return false;
    addToLibrary(upd);
    rebuildTypes();
    emit('doc', { reason: 'types' });
    emit('library');
    if (!quiet) toast(`${modelBase(t)} heeft nu het echte 3D-model van de fabrikant`);
    return true;
  } catch (e) {
    if (!quiet) toast(`Model ophalen mislukt: ${e.message}`);
    return false;
  } finally {
    busy.delete(cid); emit('real-model', cid);
  }
}

// Alle lampen in het ontwerp die nog een nagebouwd model hebben
export async function fetchAllRealModels() {
  if (!hasGdtfShare()) return toast('Alleen in de Mac-app, met een GDTF Share-login');
  if (!gsIndex()) await loadGsIndex();
  if (!gsIndex()) return toast('Log eerst in bij GDTF Share (Instellingen → Bibliotheek)');
  const seen = new Set();
  const todo = [];
  for (const f of fixtures()) {
    const t = getType(f.typeId);
    if (!t?.catalog || hasRealModel(t) || seen.has(t.catalog.id)) continue;
    seen.add(t.catalog.id);
    todo.push(t);
  }
  if (!todo.length) return toast('Alle lampen hebben al een echt model (of er is er geen te vinden)');
  let ok = 0, none = 0;
  toast(`${todo.length} lampen controleren in GDTF Share…`, 2000);
  for (const t of todo) {
    if (await fetchRealModel(t.id, { quiet: true })) ok++; else none++;
  }
  toast(`${ok} lamp${ok === 1 ? '' : 'en'} met echt 3D-model${none ? ` · ${none} niet gevonden in GDTF Share` : ''}`, 4000);
}

// Automatisch: zodra een bibliotheeklamp wordt geplaatst en je bent ingelogd
export function autoRealModel(typeId) {
  const t = getType(typeId);
  if (!t?.catalog || hasRealModel(t) || !hasGdtfShare()) return;
  if (state.autoRealModel === false) return;
  setTimeout(() => fetchRealModel(typeId, { quiet: true }).then((ok) => { if (ok) toast(`Echt 3D-model geladen voor ${modelBase(t)}`); }), 300);
}

// Lampen die al een echt model hebben maar nog niet de wielen van de fabrikant: die stil bijwerken
export async function upgradeRealModelWheels() {
  if (!hasGdtfShare()) return;
  const { loadLibrary } = await import('../../core/userLibrary.js');
  const todo = new Map();
  // ook lampen die al GDTF-wielen hadden maar nog niet de losse wielafbeeldingen (gdtfSlots): opnieuw ophalen
  for (const t of loadLibrary()) if (!t.gdtfSlots && !t.wheelsEdited && t.catalog?.id && !todo.has(t.catalog.id)) todo.set(t.catalog.id, t.id);
  if (!todo.size) return;
  if (!gsIndex()) await loadGsIndex();
  if (!gsIndex()) return;
  for (const id of todo.values()) { try { await fetchRealModel(id, { quiet: true, wheelsOnly: true }); } catch (e) { /* volgende keer */ } }
}
