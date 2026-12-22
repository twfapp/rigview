// RigView – MVR (My Virtual Rig) importeren en exporteren. MVR is het standaardformaat waarmee
// Vectorworks, Capture, grandMA3, Depence enz. een rig uitwisselen: een zip met
// GeneralSceneDescription.xml (lampen, trussen, decor met positie en patch) plus GDTF-bestanden.
//
// Assen: RigView = three.js (Y omhoog, Z naar de zaal, meters). MVR = Z omhoog, Y naar achter
// (upstage), millimeters. Omzetten: mvr = (x, -z, y) × 1000. GDTF-lampen zijn in MVR standaard
// hangend getekend (bundel omlaag); een staande lamp is 180° om de Y-as gedraaid.
import * as THREE from 'three';
import { propDef } from '../core/props.js';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

// ---------- pure hulpfuncties (ook gebruikt door de tests) ----------
const P = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1); // three → mvr (rotatie)
const PT = P.clone().transpose();
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI); // staand ↔ hangend (in mvr-assen)

// wereldmatrix van een object (keten van ouders: truss → lamp), alles in three-assen
export function worldMatrix(list, o) {
  const byId = new Map(list.map((x) => [x.id, x]));
  const chain = [];
  let cur = o;
  while (cur) { chain.unshift(cur); cur = cur.parent ? byId.get(cur.parent) : null; }
  const m = new THREE.Matrix4();
  for (const c of chain) {
    const e = new THREE.Euler(...(c.rotation || [0, 0, 0]).map((r) => (r * Math.PI) / 180));
    m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...(c.position || [0, 0, 0])), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1)));
  }
  return m;
}

// three-wereldmatrix (+ hangend ja/nee) → MVR-matrixtekst {u}{v}{w}{o}
export function toMvrMatrix(m3, { hang = null } = {}) {
  const pos = new THREE.Vector3().setFromMatrixPosition(m3);
  const rot = new THREE.Matrix4().extractRotation(m3);
  const r = P.clone().multiply(rot).multiply(PT);
  if (hang === false) r.multiply(FLIP);
  const e = r.elements; // kolommen: u = e0..2, v = e4..6, w = e8..10
  const f = (v) => { const x = Math.abs(v) < 1e-9 ? 0 : v; return +x.toFixed(6); };
  const o = [pos.x * 1000, -pos.z * 1000, pos.y * 1000].map((v) => +v.toFixed(2));
  return `{${f(e[0])},${f(e[1])},${f(e[2])}}{${f(e[4])},${f(e[5])},${f(e[6])}}{${f(e[8])},${f(e[9])},${f(e[10])}}{${o.join(',')}}`;
}

// MVR-matrixtekst → THREE.Matrix4 in mvr-assen (mm)
export function parseMvrMatrix(str) {
  const nums = String(str || '').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)?.map(Number) || [];
  const m = new THREE.Matrix4();
  if (nums.length < 12) return m;
  m.set(nums[0], nums[3], nums[6], nums[9], nums[1], nums[4], nums[7], nums[10], nums[2], nums[5], nums[8], nums[11], 0, 0, 0, 1);
  return m;
}

// mvr-matrix (mm) → RigView positie (m), rotatie (graden) en hangend
export function fromMvrMatrix(mm, { fixture = false } = {}) {
  const pos = new THREE.Vector3().setFromMatrixPosition(mm);
  let rot = new THREE.Matrix4().extractRotation(mm);
  let hang = null;
  if (fixture) {
    hang = rot.elements[10] > -0.0001; // w.z > 0 = bundel omlaag = hangend
    if (!hang) rot = rot.clone().multiply(FLIP);
  }
  const r3 = PT.clone().multiply(rot).multiply(P);
  const e = new THREE.Euler().setFromRotationMatrix(r3);
  const deg = (v) => { const d = +((v * 180) / Math.PI).toFixed(2); return Math.abs(d) < 1e-6 ? 0 : d; };
  return { position: [pos.x / 1000, pos.z / 1000, -pos.y / 1000].map((v) => +v.toFixed(4)), rotation: [deg(e.x), deg(e.y), deg(e.z)], hang };
}

// adres uit MVR: "1.101" of absoluut (1-based, 513 = universe 2 adres 1)
export function parseMvrAddress(txt) {
  const s = String(txt || '').trim();
  if (!s) return null;
  if (s.includes('.')) { const [u, a] = s.split('.').map((x) => parseInt(x, 10)); return u > 0 && a > 0 ? { universe: u, address: a } : null; }
  const v = parseInt(s, 10);
  if (!(v > 0)) return null;
  return { universe: Math.floor((v - 1) / 512) + 1, address: ((v - 1) % 512) + 1 };
}
export const mvrAbsAddress = (u, a) => (u - 1) * 512 + a;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); })).toUpperCase();
const safe = (s) => String(s || '').replace(/[^\w.-]+/g, '_');

// Eenvoudig GDTF-bestand met één blok (voor truss en decor, zodat andere programma's ze ook tekenen)
export function blockGdtf(name, [l, w, hgt]) {
  const id = uuid();
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<GDTF DataVersion="1.2"><FixtureType Name="${esc(name)}" ShortName="${esc(name)}" LongName="${esc(name)}" Manufacturer="RigView" Description="Blok uit RigView" FixtureTypeID="${id}" RefFT="" CanHaveChildren="Yes">
<AttributeDefinitions><ActivationGroups/><FeatureGroups/><Attributes/></AttributeDefinitions><Wheels/><PhysicalDescriptions/>
<Models><Model Name="Blok" Length="${l.toFixed(3)}" Width="${w.toFixed(3)}" Height="${hgt.toFixed(3)}" PrimitiveType="Cube"/></Models>
<Geometries><Geometry Name="Blok" Model="Blok" Position="{1,0,0,0}{0,1,0,0}{0,0,1,0}{0,0,0,1}"/></Geometries>
<DMXModes><DMXMode Name="Geen DMX" Geometry="Blok"><DMXChannels/><Relations/><FTMacros/></DMXMode></DMXModes><Revisions/><FTPresets/><Protocols/></FixtureType></GDTF>`;
  return zipSync({ 'description.xml': strToU8(xml) });
}

// ---------- export ----------
// objects: alle objecten van het ontwerp; getType(id) → fixturetype
export function buildMvr(objects, getType, { name = 'RigView' } = {}) {
  const files = {};
  const blocks = new Map(); // gdtf-naam → bytes
  const block = (label, dims) => {
    const nm = `RigView@${safe(label)}_${dims.map((v) => v.toFixed(2)).join('x')}.gdtf`;
    if (!blocks.has(nm)) blocks.set(nm, blockGdtf(label, dims));
    return nm;
  };
  const focus = [];
  const parts = [];
  const rvTypes = []; // RigView-lamptype per lamp (zodat RigView ↔ RigView exact hetzelfde type terugvindt)
  const fixtures = objects.filter((o) => o.type === 'fixture');
  for (const o of objects) {
    const m = worldMatrix(objects, o);
    if (o.type === 'fixture') {
      const t = getType(o.typeId) || {};
      const [model, mode] = String(t.name || 'Fixture').split(' · ');
      const man = t.manufacturer && t.manufacturer !== 'Generiek' ? t.manufacturer : 'Generic';
      const spec = t.gdtf?.file ? t.gdtf.file.replace(/^.*[\\/]/, '') : `${safe(man)}@${safe(model)}.gdtf`;
      let focusRef = '';
      if (Array.isArray(o.focus) && o.focus.length === 3) {
        const fu = uuid();
        focus.push(`<FocusPoint uuid="${fu}" name="${esc(`Focus ${o.fid ?? ''}`)}"><Matrix>${toMvrMatrix(new THREE.Matrix4().makeTranslation(...o.focus))}</Matrix></FocusPoint>`);
        focusRef = `<Focus>${fu}</Focus>`;
      }
      const addr = o.universe && o.address ? `<Addresses><Address break="0">${mvrAbsAddress(o.universe, o.address)}</Address></Addresses>` : '<Addresses/>';
      const fxId = uuid();
      rvTypes.push(`<Fixture uuid="${fxId}" typeId="${esc(o.typeId)}"/>`);
      parts.push(`<Fixture uuid="${fxId}" name="${esc(o.name || model)}"><Matrix>${toMvrMatrix(m, { hang: o.hang !== false })}</Matrix><GDTFSpec>${esc(spec)}</GDTFSpec><GDTFMode>${esc(t.gdtf?.mode || mode || t.catalog?.mode || 'Default')}</GDTFMode>${focusRef}<FixtureID>${esc(o.fid ?? '')}</FixtureID><FixtureIDNumeric>${Number(o.fid) || 0}</FixtureIDNumeric><UnitNumber>0</UnitNumber>${addr}<Color>${esc(o.gel || '')}</Color><CustomCommands/><Mappings/></Fixture>`);
    } else if (o.type === 'truss' || o.type === 'pipe') {
      const sz = o.type === 'pipe' ? (o.diameter || 0.048) : (o.size || 0.29);
      const L = o.length || 3;
      // blok gecentreerd op het midden van de truss (RigView: lengte langs x, midden = positie)
      const gd = block(o.type === 'pipe' ? 'Trekstang' : 'Truss', [L, sz, sz]);
      parts.push(`<Truss uuid="${uuid()}" name="${esc(o.name || 'Truss')}"><Matrix>${toMvrMatrix(m)}</Matrix><GDTFSpec>${esc(gd)}</GDTFSpec><GDTFMode>Geen DMX</GDTFMode></Truss>`);
    } else if (['stage', 'box', 'wall', 'screen', 'prop'].includes(o.type)) {
      const pd = o.type === 'prop' ? propDef(o) : null;
      const dims = pd ? [pd.w, pd.d, pd.h] : o.type === 'wall' ? [o.width || 1, o.thickness || 0.05, o.height || 1] : o.type === 'screen' ? [o.width || 1, 0.1, o.height || 1] : [o.width || 1, o.depth || 1, o.height || 1];
      // RigView: vloer/blok staat op zijn positie (onderkant), MVR-blok is gecentreerd → halve hoogte omhoog
      const mm = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, o.type === 'screen' || o.type === 'wall' ? dims[2] / 2 : dims[2] / 2, 0));
      const gd = block(pd ? pd.name : { stage: 'Toneel', box: 'Blok', wall: 'Wand', screen: 'Scherm' }[o.type], [dims[0], dims[1], dims[2]]);
      parts.push(`<SceneObject uuid="${uuid()}" name="${esc(o.name || o.type)}"><Matrix>${toMvrMatrix(mm)}</Matrix><GDTFSpec>${esc(gd)}</GDTFSpec><GDTFMode>Geen DMX</GDTFMode></SceneObject>`);
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<GeneralSceneDescription verMajor="1" verMinor="6" provider="RigView" providerVersion="1">
<UserData><Data provider="RigView" ver="1">${rvTypes.join('')}</Data></UserData>
<Scene><AUXData>${focus.join('')}</AUXData>
<Layers><Layer uuid="${uuid()}" name="${esc(name)}"><ChildList>
${parts.join('\n')}
</ChildList></Layer></Layers></Scene>
</GeneralSceneDescription>`;
  files['GeneralSceneDescription.xml'] = strToU8(xml);
  blocks.forEach((b, nm) => (files[nm] = b));
  return { zip: zipSync(files, { level: 6 }), counts: { fixtures: fixtures.length, parts: parts.length } };
}

// ---------- import (lezen) ----------
// geeft een platte lijst terug; de app maakt er objecten en fixturetypes van (actions/mvr.js)
export function readMvr(bytes) {
  const files = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const key = Object.keys(files).find((k) => /GeneralSceneDescription\.xml$/i.test(k));
  if (!key) throw new Error('geen GeneralSceneDescription.xml in dit bestand');
  const doc = new DOMParser().parseFromString(strFromU8(files[key]), 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('GeneralSceneDescription.xml is ongeldig');
  const rvType = new Map();
  doc.querySelectorAll('UserData > Data[provider="RigView"] > Fixture').forEach((f) => rvType.set(f.getAttribute('uuid'), f.getAttribute('typeId')));
  const focusPts = new Map();
  doc.querySelectorAll('FocusPoint').forEach((fp) => focusPts.set(fp.getAttribute('uuid'), parseMvrMatrix(fp.querySelector(':scope > Matrix')?.textContent)));
  const items = [];
  const kidText = (el, tag) => [...el.children].find((c) => c.tagName === tag)?.textContent?.trim() || '';
  const walk = (el, parentM, layer) => {
    for (const c of el.children) {
      const tag = c.tagName;
      if (tag === 'Layer') { walk(c, parentM, c.getAttribute('name') || layer); continue; }
      if (tag === 'ChildList' || tag === 'Layers') { walk(c, parentM, layer); continue; }
      if (!['Fixture', 'Truss', 'SceneObject', 'GroupObject', 'Support', 'VideoScreen', 'Projector'].includes(tag)) continue;
      const local = parseMvrMatrix(kidText(c, 'Matrix'));
      const m = parentM.clone().multiply(local);
      if (tag !== 'GroupObject') {
        const addrEl = c.querySelector(':scope > Addresses > Address');
        const fu = kidText(c, 'Focus');
        items.push({
          tag, layer, name: c.getAttribute('name') || '', matrix: m, uuid: c.getAttribute('uuid') || '', rvType: rvType.get(c.getAttribute('uuid')) || null,
          spec: kidText(c, 'GDTFSpec'), mode: kidText(c, 'GDTFMode'),
          fid: kidText(c, 'FixtureID') || kidText(c, 'FixtureIDNumeric'),
          address: addrEl ? parseMvrAddress(addrEl.textContent) : null,
          focus: fu && focusPts.has(fu) ? new THREE.Vector3().setFromMatrixPosition(focusPts.get(fu)) : null,
        });
      }
      const cl = [...c.children].find((x) => x.tagName === 'ChildList');
      if (cl) walk(cl, m, layer);
    }
  };
  const layers = doc.querySelector('Scene > Layers');
  if (layers) walk(layers, new THREE.Matrix4(), '');
  // GDTF-bestanden in de zip (op bestandsnaam, zonder map en hoofdletterongevoelig)
  const gdtf = new Map();
  for (const k of Object.keys(files)) if (/\.gdtf$/i.test(k)) gdtf.set(k.split('/').pop().toLowerCase(), files[k]);
  return { items, gdtf };
}

// afmetingen van een blok-GDTF (truss/decor): grootste Model of de som van de geometrie
export function gdtfBlockSize(bytes) {
  try {
    const files = unzipSync(bytes);
    const k = Object.keys(files).find((x) => /description\.xml$/i.test(x));
    const doc = new DOMParser().parseFromString(strFromU8(files[k]), 'application/xml');
    const ms = [...doc.querySelectorAll('Models > Model')].map((m) => [+m.getAttribute('Length') || 0, +m.getAttribute('Width') || 0, +m.getAttribute('Height') || 0]);
    if (!ms.length) return null;
    return ms.reduce((a, b) => (a[0] * a[1] * a[2] >= b[0] * b[1] * b[2] ? a : b));
  } catch (e) { return null; }
}
