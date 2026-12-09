// RigView – echte 3D-modellen van de fabrikant (uit GDTF-bestanden).
// De modelbestanden (glb of 3ds) worden apart op de Mac bewaard; hier worden ze geladen en
// in elkaar gezet volgens de GDTF-geometrieboom (voet → beugel/pan → kop/tilt → bundel).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { emit } from '../core/store.js';

const mem = new Map();     // key -> Uint8Array
const parsed = new Map();  // key -> THREE.Object3D (of 'loading' / 'failed')

const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

export function storeModels(files) {
  for (const [key, u8] of Object.entries(files || {})) {
    mem.set(key, u8);
    try { window.rigview?.modelSave?.(key, b64(u8)); } catch (e) { /* negeren */ }
  }
}

export const modelBytes = (key) => bytesFor(key);

function bytesFor(key) {
  if (mem.has(key)) return mem.get(key);
  try { const s = window.rigview?.modelLoad?.(key); if (s) { const u = unb64(s); mem.set(key, u); return u; } } catch (e) {}
  return null;
}

function parse(ref) {
  const st = parsed.get(ref.key);
  if (st) return st;
  const bytes = bytesFor(ref.key);
  if (!bytes) { parsed.set(ref.key, 'failed'); return 'failed'; }
  parsed.set(ref.key, 'loading');
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const done = (obj) => {
    // glTF is Y-boven; GDTF is Z-boven → 90° om X draaien
    const wrap = new THREE.Group();
    if (ref.kind === 'glb') obj.rotation.x = Math.PI / 2;
    wrap.add(obj);
    wrap.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    parsed.set(ref.key, wrap);
    emit('gdtf-model-ready', ref.key);
  };
  try {
    if (ref.kind === 'glb') new GLTFLoader().parse(buf, '', (g) => done(g.scene), () => parsed.set(ref.key, 'failed'));
    else done(new TDSLoader().parse(buf, ''));
  } catch (e) { parsed.set(ref.key, 'failed'); }
  return 'loading';
}

// Zijn alle modellen van dit type klaar? Zo niet: laden starten en false teruggeven.
export function modelsReady(tree) {
  let ok = true;
  const visit = (n) => {
    if (n.model?.ref) { const st = parse(n.model.ref); if (st === 'loading') ok = false; }
    n.children.forEach(visit);
  };
  visit(tree);
  return ok;
}

function gdtfMatrix(arr) {
  const m = new THREE.Matrix4();
  if (arr && arr.length >= 12) m.set(arr[0], arr[1], arr[2], arr[3], arr[4], arr[5], arr[6], arr[7], arr[8], arr[9], arr[10], arr[11], 0, 0, 0, 1);
  return m;
}

function modelMesh(model) {
  const src = parsed.get(model.ref?.key);
  if (!src || typeof src === 'string') return null;
  const obj = src.clone(true);
  // schalen naar de afmetingen uit de GDTF (Length = x, Width = y, Height = z)
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const want = new THREE.Vector3(model.length || size.x, model.width || size.y, model.height || size.z);
  if (size.x > 1e-4 && size.y > 1e-4 && size.z > 1e-4) {
    const sx = want.x / size.x, sy = want.y / size.y, sz = want.z / size.z;
    // alleen schalen als het duidelijk niet klopt (bv. model in mm i.p.v. m)
    const avg = (sx + sy + sz) / 3;
    if (avg > 1.5 || avg < 0.66) obj.scale.multiplyScalar(avg);
  }
  return obj;
}

// Bouwt de boom. Geeft { root, pan, tilt, beam } terug (GDTF-ruimte).
export function buildGdtfTree(tree) {
  const out = { pan: null, tilt: null, beam: null };
  let axisDepth = 0;
  const build = (n) => {
    const g = new THREE.Group();
    g.name = n.name;
    gdtfMatrix(n.matrix).decompose(g.position, g.quaternion, g.scale);
    // draaiende assen krijgen een binnengroep, zodat pan/tilt bovenop de GDTF-stand komt
    const inner = n.tag === 'Axis' ? new THREE.Group() : g;
    if (inner !== g) g.add(inner);
    const mesh = n.model ? modelMesh(n.model) : null;
    if (mesh) inner.add(mesh);
    if (n.tag === 'Axis') {
      if (axisDepth === 0 && !out.pan) out.pan = inner;
      else if (axisDepth === 1 && !out.tilt) out.tilt = inner;
      axisDepth++;
      n.children.forEach((c) => inner.add(build(c)));
      axisDepth--;
    } else {
      if (n.tag === 'Beam' && !out.beam) out.beam = g;
      n.children.forEach((c) => g.add(build(c)));
    }
    return g;
  };
  out.root = build(tree);
  return out;
}
