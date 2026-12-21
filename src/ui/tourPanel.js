// RigView – Tourmodus. Eén masterrig en per zaal een eigen versie (kopie van de master die je
// aanpast aan het huisrig). Alles zit in hetzelfde showbestand (doc.tour). Per zaal zie je meteen
// wat er anders is dan de master: lampen die ontbreken of erbij komen, ander type, andere patch,
// verplaatst, en trussen die anders hangen.
import * as THREE from 'three';
import { h, clear, toast, modal } from './dom.js';
import { state, on, getType, getObj, select, loadDoc, setDirty } from '../core/store.js';
import { ctx } from '../app/context.js';
import { registerPanel, renderPanel, showPanel } from './docks.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const uid = () => Math.random().toString(36).slice(2, 9);
const m2 = (v) => `${v.toFixed(2).replace('.', ',')} m`;

export function tour() {
  const d = state.doc;
  if (!d.tour) d.tour = { active: 'master', versions: [{ id: 'master', name: 'Main', city: '', date: '', notes: '' }] };
  return d.tour;
}
export const active = () => tour().versions.find((v) => v.id === tour().active) || tour().versions[0];

// Huidige objecten in de actieve versie bewaren (zodat elke versie z'n eigen rig heeft)
function stash() {
  const t = tour();
  const v = active();
  v.objects = clone(state.doc.objects);
  v.customTypes = clone(state.doc.customTypes || []);
  return t;
}

export function objectsOf(v) {
  if (v.id === active().id) return state.doc.objects;
  return v.objects || [];
}

// Wissel naar een andere versie: actieve rig opbergen, de andere laden
export function switchTo(id) {
  const t = stash();
  const target = t.versions.find((v) => v.id === id);
  if (!target) return;
  t.active = id;
  const doc = { ...state.doc, objects: clone(target.objects || []), tour: t };
  if (target.customTypes) doc.customTypes = clone(target.customTypes);
  const fp = state.filePath;
  loadDoc(doc, fp);
  setDirty(true);
  toast(`Nu: ${target.name}`);
}

export function newVenue() {
  const city = h('input', { class: 'inp', placeholder: 'bv. Carré' });
  const place = h('input', { class: 'inp', placeholder: 'Plaats' });
  const date = h('input', { class: 'inp', type: 'date' });
  modal({
    title: 'Extra zaal op de tour',
    body: h('div', { class: 'venue-form' },
      h('p', { class: 'hint' }, 'Begint als kopie van de main. Pas daarna aan wat er in deze zaal anders hangt of ontbreekt; het verschil met de main zie je in het venster Tour.'),
      h('label', {}, 'Zaal', city), h('label', {}, 'Plaats', place), h('label', {}, 'Datum', date)),
    actions: [{ label: 'Annuleren' }, { label: 'Aanmaken', primary: true, onClick: () => {
      const t = stash();
      const master = t.versions.find((v) => v.id === 'master');
      const v = { id: uid(), name: city.value.trim() || `Zaal ${t.versions.length}`, city: place.value.trim(), date: date.value, notes: '', objects: clone(master.objects || []), customTypes: clone(master.customTypes || []) };
      t.versions.push(v);
      t.versions.sort((a, b) => (a.id === 'master' ? -1 : b.id === 'master' ? 1 : String(a.date || '9').localeCompare(String(b.date || '9'))));
      switchTo(v.id);
      showPanel('tour');
    } }],
  });
}

// ---------- vergelijken ----------
function worldOf(list, o) {
  // wereldpositie door de ouderketen (truss → lamp) op te tellen, inclusief rotaties
  const byId = new Map(list.map((x) => [x.id, x]));
  const m = new THREE.Matrix4();
  let cur = o;
  const chain = [];
  while (cur) { chain.unshift(cur); cur = cur.parent ? byId.get(cur.parent) : null; }
  for (const c of chain) {
    const e = new THREE.Euler(...(c.rotation || [0, 0, 0]).map((r) => (r * Math.PI) / 180));
    m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...(c.position || [0, 0, 0])), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1)));
  }
  return new THREE.Vector3().setFromMatrixPosition(m);
}

export function compare(masterObjs, venueObjs) {
  const key = (o) => (o.fid != null ? `f${o.fid}` : null);
  const fxM = new Map(masterObjs.filter((o) => o.type === 'fixture' && key(o)).map((o) => [key(o), o]));
  const fxV = new Map(venueObjs.filter((o) => o.type === 'fixture' && key(o)).map((o) => [key(o), o]));
  const rows = [];
  const tname = (id) => getType(id)?.name || id;
  const parentName = (list, o) => list.find((x) => x.id === o.parent)?.name || '—';
  for (const [k, m] of fxM) {
    const v = fxV.get(k);
    if (!v) { rows.push({ kind: 'missing', fid: m.fid, text: `${m.fid} ${tname(m.typeId)} ontbreekt (hing aan ${parentName(masterObjs, m)})` }); continue; }
    if (v.typeId !== m.typeId) rows.push({ kind: 'type', fid: m.fid, id: v.id, text: `${m.fid}: ${tname(m.typeId)} → ${tname(v.typeId)}` });
    if ((v.universe || 0) !== (m.universe || 0) || (v.address || 0) !== (m.address || 0)) rows.push({ kind: 'patch', fid: m.fid, id: v.id, text: `${m.fid}: patch ${m.universe || '–'}.${m.address || '–'} → ${v.universe || '–'}.${v.address || '–'}` });
    // hangt hij nog op dezelfde plek aan dezelfde truss, dan is alleen de truss verplaatst (staat hieronder)
    const sameRig = parentName(masterObjs, m) === parentName(venueObjs, v) && m.parent && v.parent;
    const d = sameRig ? new THREE.Vector3(...(m.position || [0, 0, 0])).distanceTo(new THREE.Vector3(...(v.position || [0, 0, 0]))) : worldOf(masterObjs, m).distanceTo(worldOf(venueObjs, v));
    if (d > 0.25) rows.push({ kind: 'moved', fid: m.fid, id: v.id, text: `${m.fid}: ${m2(d)} verplaatst${parentName(masterObjs, m) !== parentName(venueObjs, v) ? ` (${parentName(masterObjs, m)} → ${parentName(venueObjs, v)})` : ''}` });
  }
  for (const [k, v] of fxV) if (!fxM.has(k)) rows.push({ kind: 'extra', fid: v.fid, id: v.id, text: `${v.fid} ${tname(v.typeId)} extra (aan ${parentName(venueObjs, v)})` });
  // trussen/trekstangen op naam
  const rigs = (list) => new Map(list.filter((o) => o.type === 'truss' || o.type === 'pipe').map((o) => [o.name || o.id, o]));
  const rM = rigs(masterObjs), rV = rigs(venueObjs);
  for (const [n, m] of rM) {
    const v = rV.get(n);
    if (!v) { rows.push({ kind: 'missing', text: `${n} ontbreekt` }); continue; }
    if (Math.abs((v.length || 0) - (m.length || 0)) > 0.05) rows.push({ kind: 'rig', id: v.id, text: `${n}: lengte ${m2(m.length || 0)} → ${m2(v.length || 0)}` });
    const pm = worldOf(masterObjs, m), pv = worldOf(venueObjs, v);
    if (Math.abs(pm.y - pv.y) > 0.1) rows.push({ kind: 'rig', id: v.id, text: `${n}: hoogte ${m2(pm.y)} → ${m2(pv.y)}` });
    if (Math.abs(pm.z - pv.z) > 0.2) rows.push({ kind: 'rig', id: v.id, text: `${n}: ${m2(Math.abs(pm.z - pv.z))} ${pv.z > pm.z ? 'naar voren' : 'naar achteren'}` });
  }
  for (const [n, v] of rV) if (!rM.has(n)) rows.push({ kind: 'extra', id: v.id, text: `${n} extra` });
  const order = { missing: 0, type: 1, extra: 2, patch: 3, moved: 4, rig: 5 };
  return rows.sort((a, b) => order[a.kind] - order[b.kind] || (a.fid || 0) - (b.fid || 0));
}

const KIND = { missing: ['Ontbreekt', 'bad'], type: ['Ander type', 'warn'], extra: ['Extra', 'info'], patch: ['Patch', 'info'], moved: ['Verplaatst', 'info'], rig: ['Truss', 'warn'] };

function render(el) {
  clear(el);
  const t = tour();
  const cur = active();
  const isMaster = cur.id === 'master';
  el.append(h('div', { class: 'tour-head' },
    h('div', { class: 'hint' }, 'Eén main (je eigen rig), de andere zalen als extra versie daarvan. Alles in hetzelfde showbestand.'),
    h('div', { class: 'tour-btns' }, h('button', { class: 'btn primary', onclick: newVenue }, '+ Extra zaal'),
      t.versions.length > 1 ? h('button', { class: 'btn', onclick: () => import('../io/printPlan.js').then((m) => m.printTourBook()) }, 'Tourboek (PDF)') : null)));
  const list = h('div', { class: 'tour-list' });
  for (const v of t.versions) {
    const on = v.id === cur.id;
    let diffN = '';
    if (v.id !== 'master') {
      const mObjs = objectsOf(t.versions.find((x) => x.id === 'master'));
      const n = compare(mObjs, objectsOf(v)).length;
      diffN = n ? `${n} verschil${n === 1 ? '' : 'len'}` : 'gelijk aan main';
    }
    list.append(h('div', { class: `tour-item ${on ? 'on' : ''}`, onclick: () => { if (!on) switchTo(v.id); } },
      h('div', { class: 't-name' }, v.id === 'master' ? '★ Main' : v.name, v.id === 'master' && v.name && !/^(main|masterrig)$/i.test(v.name) ? h('span', { class: 't-sub' }, ` · ${v.name}`) : null),
      h('div', { class: 't-sub' }, [v.city, v.date ? new Date(v.date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) : '', diffN].filter(Boolean).join(' · ')),
      v.id !== 'master' ? h('button', { class: 'x', title: 'Zaal verwijderen', onclick: (e) => {
        e.stopPropagation();
        modal({ title: `${v.name} verwijderen?`, body: h('p', {}, 'Deze extra zaal verdwijnt uit de tour. De main blijft.'), actions: [{ label: 'Annuleren' }, { label: 'Verwijderen', danger: true, onClick: () => {
          if (on) switchTo('master');
          t.versions = t.versions.filter((x) => x.id !== v.id); setDirty(true); renderPanel('tour');
        } }] });
      } }, '×') : null));
  }
  el.append(list);

  if (!isMaster) {
    const master = t.versions.find((x) => x.id === 'master');
    const rows = compare(objectsOf(master), state.doc.objects);
    el.append(h('div', { class: 'group-h' }, `Verschil met de main (${rows.length})`));
    if (!rows.length) el.append(h('div', { class: 'hint' }, 'Deze zaal is precies gelijk aan de main.'));
    const box = h('div', { class: 'tour-diff' });
    rows.forEach((r) => box.append(h('div', { class: `d-row ${r.id ? 'click' : ''}`, onclick: () => { if (r.id && getObj(r.id)) { select([r.id]); ctx.viewport?.frameObjects?.([r.id]); } } },
      h('span', { class: `tag ${KIND[r.kind][1]}` }, KIND[r.kind][0]), h('span', {}, r.text))));
    el.append(box);
    const notes = h('textarea', { class: 'inp', rows: 3, placeholder: 'Notities voor deze zaal (laaddeur, huisrig, contact…)', value: cur.notes || '' });
    notes.addEventListener('change', () => { cur.notes = notes.value; setDirty(true); });
    el.append(h('div', { class: 'group-h' }, 'Notities'), notes);
    el.append(h('div', { class: 'tour-btns' },
      h('button', { class: 'btn', onclick: () => { const txt = `${cur.name}${cur.city ? ` – ${cur.city}` : ''}${cur.date ? ` (${cur.date})` : ''}\nVerschil met de main:\n${rows.map((r) => `- [${KIND[r.kind][0]}] ${r.text}`).join('\n') || '- geen'}\n${cur.notes ? `\nNotities:\n${cur.notes}\n` : ''}`; navigator.clipboard?.writeText(txt).then(() => toast('Verschillenlijst gekopieerd')); } }, 'Lijst kopiëren'),
      h('button', { class: 'btn', onclick: () => import('../io/printPlan.js').then((m) => m.printPlan()) }, 'Bouwschema van deze zaal (PDF)')));
  }
  el.append(h('div', { class: 'group-h' }, `Patchlijst ${isMaster ? 'main' : cur.name}`),
    h('div', { class: 'hint' }, 'Print de invul-patchlijst, vul in de zaal per lamp OK / Weg of het echte adres in, en scan hem daarna weer in.'),
    h('div', { class: 'tour-btns' },
      h('button', { class: 'btn', onclick: () => import('../io/printPlan.js').then((m) => m.printPatchForm()) }, 'Invul-patchlijst (PDF)'),
      h('button', { class: 'btn', onclick: () => import('../app/actions/scanPatch.js').then((m) => m.scanPatchForm()) }, 'Ingevulde lijst inscannen…')));
  if (isMaster && t.versions.length > 1) {
    el.append(h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Let op: wijzigingen in de main gaan niet vanzelf naar de extra zalen. Klik een zaal aan om z\'n verschillen te zien.'));
  }
}

export function initTourPanel() {
  registerPanel('tour', { title: () => 'Tour', render });
  let pend = false;
  const soon = () => { if (pend) return; pend = true; setTimeout(() => { pend = false; renderPanel('tour'); }, 250); };
  on('doc', soon);
  on('object', soon);
}
