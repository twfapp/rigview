// RigView – eigen zaal/decor als 3D-bestand (SketchUp-export, Vectorworks, Blender, …).
// Formaten: .glb/.gltf, .obj, .3ds, .dae, .fbx, .stl. Het bestand wordt op de Mac bewaard
// (zelfde opslag als de echte lampmodellen) en hier geladen, geschaald en neutraal gekleurd.
import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { emit, state } from '../core/store.js';
import { modelBytes } from './gdtfModels.js';

// snelle raycasts (bundels die op een grote zaal vallen) – alleen voor meshes met een boundsTree
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export const UNITS = { auto: 'Automatisch', m: 'meter', cm: 'centimeter', mm: 'millimeter', in: 'inch', ft: 'feet' };
const UNIT_SCALE = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 };

const cache = new Map(); // key -> Object3D | 'loading' | 'failed'

async function parseModel(key, ext, bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const text = () => new TextDecoder().decode(bytes);
  switch (ext) {
    case 'glb': case 'gltf': {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      return new Promise((res, rej) => new GLTFLoader().parse(ext === 'glb' ? buf : text(), '', (g) => res(g.scene), rej));
    }
    case 'obj': { const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'); return new OBJLoader().parse(text()); }
    case '3ds': { const { TDSLoader } = await import('three/examples/jsm/loaders/TDSLoader.js'); return new TDSLoader().parse(buf, ''); }
    case 'dae': { const { ColladaLoader } = await import('three/examples/jsm/loaders/ColladaLoader.js'); return new ColladaLoader().parse(text(), '').scene; }
    case 'fbx': { const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js'); return new FBXLoader().parse(buf, ''); }
    case 'stl': {
      const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
      return new THREE.Mesh(new STLLoader().parse(buf), new THREE.MeshStandardMaterial());
    }
    default: throw new Error(`onbekend formaat .${ext}`);
  }
}

// Neutrale, licht-ontvangende materialen; kleur van het origineel blijft (gedempt) behouden
function neutralize(root) {
  root.traverse((m) => {
    if (!m.isMesh) return;
    const src = Array.isArray(m.material) ? m.material[0] : m.material;
    const c = src?.color ? src.color.clone() : new THREE.Color(0.55, 0.55, 0.55);
    const hsl = {}; c.getHSL(hsl);
    c.setHSL(hsl.h, Math.min(0.5, hsl.s), Math.min(0.75, Math.max(0.12, hsl.l)));
    m.material = new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
    m.castShadow = true; m.receiveShadow = true;
    m.userData.solid = true;
    try { m.geometry.computeBoundsTree(); } catch (e) { /* oude geometrie */ }
  });
}

// Eenheid raden: een zaal of decor is meestal tussen ±3 en 100 m groot. Kies de eenheid waarbij
// het model het dichtst bij ±20 m uitkomt (meter heeft voorrang als die al past).
function guessUnit(size) {
  const s = Math.max(size.x, size.y, size.z) || 1;
  if (s >= 3 && s <= 150) return 'm';
  let best = 'm', bd = Infinity;
  for (const u of ['cm', 'mm', 'in', 'ft']) {
    const d = Math.abs(Math.log((s * UNIT_SCALE[u]) / 20));
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}

function load(o) {
  const key = o.modelKey;
  const st = cache.get(key);
  if (st) return st;
  const bytes = modelBytes(key);
  if (!bytes) { cache.set(key, 'failed'); return 'failed'; }
  cache.set(key, 'loading');
  parseModel(key, o.ext, bytes).then((obj) => {
    neutralize(obj);
    cache.set(key, obj);
    // alle objecten met dit model opnieuw opbouwen
    for (const x of state.doc.objects.filter((x) => x.modelKey === key)) emit('object', { id: x.id, patch: { __reload: 1 } });
  }).catch((e) => { console.error(e); cache.set(key, 'failed'); import('../ui/dom.js').then((m) => m.toast(`3D-model niet te laden: ${e.message}`, 5000)); });
  return 'loading';
}

export function buildModel(o) {
  const g = new THREE.Group();
  const st = load(o);
  if (st === 'loading' || st === 'failed') {
    // tijdelijke doos zolang het model laadt (of als het bestand ontbreekt)
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: st === 'failed' ? 0x803030 : 0x444444, wireframe: true }));
    box.position.y = 0.5;
    g.add(box);
    return g;
  }
  const inner = st.clone(true);
  const wrap = new THREE.Group();
  wrap.add(inner);
  if (o.zUp) inner.rotation.x = -Math.PI / 2;
  wrap.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(wrap);
  const unit = o.unit && o.unit !== 'auto' ? o.unit : guessUnit(box.getSize(new THREE.Vector3()));
  const s = (UNIT_SCALE[unit] || 1) * (o.scale || 1);
  wrap.scale.setScalar(s);
  wrap.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(wrap);
  if (o.center !== false) {
    const c = box.getCenter(new THREE.Vector3());
    wrap.position.set(-c.x, -box.min.y, -c.z);
  }
  g.add(wrap);
  g.userData.modelUnit = unit;
  g.userData.modelSize = box.getSize(new THREE.Vector3()).toArray();
  return g;
}
