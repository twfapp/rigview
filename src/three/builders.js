import { buildModel } from './venueModel.js';
// Bouwt 3D-modellen voor scène-objecten en fixtures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { isMoving } from '../core/library.js';
import { makePropBuilder, seatedPersonGeometry } from './props.js';
import { modelsReady, buildGdtfTree } from './gdtfModels.js';

const matCache = new Map();
export function stdMat(color, { rough = 0.7, metal = 0.0, emissive = null } = {}) {
  const key = `${color}|${rough}|${metal}|${emissive}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (emissive) { m.emissive = new THREE.Color(emissive); }
  matCache.set(key, m);
  return m;
}

const BODY = () => stdMat('#2b2d33', { rough: 0.42, metal: 0.25 });
const BODY_DARK = () => stdMat('#191a1e', { rough: 0.55, metal: 0.2 });

function cyl(r, h, axis = 'y', seg = 16) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

function tubeBetween(a, b, r, seg = 8) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

// ---------- Truss ----------
export function buildTruss(o) {
  const L = Math.max(0.5, o.length || 3);
  const s = o.size || 0.29;
  const h = s / 2;
  const geos = [];
  const chordR = 0.024, lace = 0.009;
  let corners;
  if (o.style === 'tri') {
    corners = [[0, h], [-h * 0.87, -h / 2], [h * 0.87, -h / 2]].map(([z, y]) => new THREE.Vector2(y, z));
  } else {
    corners = [[-h, -h], [-h, h], [h, h], [h, -h]].map(([y, z]) => new THREE.Vector2(y, z));
  }
  for (const c of corners) {
    const g = cyl(chordR, L, 'x', 10);
    g.translate(0, c.x, c.y);
    geos.push(g);
  }
  const bays = Math.max(1, Math.round(L / s));
  const step = L / bays;
  for (let i = 0; i < bays; i++) {
    const x0 = -L / 2 + i * step, x1 = x0 + step;
    for (let k = 0; k < corners.length; k++) {
      const c0 = corners[k], c1 = corners[(k + 1) % corners.length];
      const flip = (i + k) % 2 === 0;
      geos.push(tubeBetween(
        new THREE.Vector3(flip ? x0 : x1, c0.x, c0.y),
        new THREE.Vector3(flip ? x1 : x0, c1.x, c1.y), lace, 6));
      if (i === 0) geos.push(tubeBetween(new THREE.Vector3(x0, c0.x, c0.y), new THREE.Vector3(x0, c1.x, c1.y), lace, 6));
      geos.push(tubeBetween(new THREE.Vector3(x1, c0.x, c0.y), new THREE.Vector3(x1, c1.x, c1.y), lace, 6));
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos), stdMat(o.color || '#b9bec6', { rough: 0.32, metal: 0.85 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  geos.forEach((g) => g.dispose());
  // Onzichtbare pick-box zodat de truss makkelijk aan te klikken is
  const pick = new THREE.Mesh(new THREE.BoxGeometry(L, s, s), new THREE.MeshBasicMaterial({ visible: false }));
  pick.userData.pickOnly = true;
  pick.userData.rigSurface = 'truss';
  const g = new THREE.Group();
  g.add(mesh, pick);
  g.userData.hangY = -s / 2;
  return g;
}

export function buildPipe(o) {
  const L = Math.max(0.5, o.length || 6);
  const d = o.diameter || 0.048;
  const mesh = new THREE.Mesh(cyl(d / 2, L, 'x', 12), stdMat(o.color || '#2a2c30', { rough: 0.4, metal: 0.8 }));
  mesh.castShadow = true;
  const pick = new THREE.Mesh(new THREE.BoxGeometry(L, 0.2, 0.2), new THREE.MeshBasicMaterial({ visible: false }));
  pick.userData.pickOnly = true;
  pick.userData.rigSurface = 'pipe';
  const g = new THREE.Group();
  g.add(mesh, pick);
  g.userData.hangY = -d / 2;
  return g;
}

export function buildStage(o) {
  const w = o.width || 12, d = o.depth || 8, h = o.height || 1;
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), stdMat(o.color || '#2b2b2e', { rough: 0.62, metal: 0.05 }));
  top.position.y = h - 0.02;
  top.receiveShadow = true; top.castShadow = true;
  top.userData.solid = true;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(0.01, h - 0.04), d), stdMat('#0c0c0e', { rough: 0.95 }));
  skirt.position.y = (h - 0.04) / 2;
  skirt.receiveShadow = true;
  skirt.userData.solid = true;
  g.add(top, skirt);
  return g;
}

export function buildBox(o) {
  const w = o.width || 1, h = o.height || 1, d = o.depth || 1;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stdMat(o.color || '#8a8f99', { rough: 0.8 }));
  m.position.y = h / 2;
  m.castShadow = true; m.receiveShadow = true; m.userData.solid = true;
  const g = new THREE.Group(); g.add(m); return g;
}

export function buildWall(o) {
  const w = o.width || 10, h = o.height || 6, t = o.thickness || 0.05;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), stdMat(o.color || '#e8e6e0', { rough: 0.92 }));
  m.position.y = h / 2;
  m.receiveShadow = true; m.castShadow = true; m.userData.solid = true;
  const g = new THREE.Group(); g.add(m); return g;
}

export function buildScreen(o) {
  const w = o.width || 4, h = o.height || 2.25;
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.12), BODY_DARK());
  frame.position.set(0, h / 2, -0.07);
  frame.userData.solid = true; frame.castShadow = true;
  const b = o.brightness ?? 0;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(o.color || '#1a3cff').multiplyScalar(0.05 + b * 1.6) }));
  face.position.set(0, h / 2, 0);
  face.userData.solid = true;
  g.add(frame, face);
  return g;
}

export function buildPerson(o) {
  const H = o.height || 1.8, s = H / 1.8;
  const mat = stdMat(o.color || '#c9c3b8', { rough: 0.85 });
  if (o.style === 'sit') {
    const m = new THREE.Mesh(seatedPersonGeometry(s), mat);
    m.castShadow = true; m.receiveShadow = true; m.userData.solid = true;
    const g = new THREE.Group(); g.add(m); return g;
  }
  const parts = [];
  const legs = new THREE.CapsuleGeometry(0.075 * s, 0.75 * s, 4, 10);
  const l1 = legs.clone(); l1.translate(-0.1 * s, 0.45 * s, 0);
  const l2 = legs.clone(); l2.translate(0.1 * s, 0.45 * s, 0);
  const torso = new THREE.CapsuleGeometry(0.17 * s, 0.42 * s, 4, 12); torso.scale(1, 1, 0.65); torso.translate(0, 1.18 * s, 0);
  const arms = new THREE.CapsuleGeometry(0.055 * s, 0.6 * s, 4, 8);
  const a1 = arms.clone(); a1.translate(-0.25 * s, 1.15 * s, 0);
  const a2 = arms.clone(); a2.translate(0.25 * s, 1.15 * s, 0);
  const head = new THREE.SphereGeometry(0.11 * s, 16, 12); head.translate(0, 1.66 * s, 0);
  parts.push(l1, l2, torso, a1, a2, head);
  const m = new THREE.Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed ? p.toNonIndexed() : p)), mat);
  m.castShadow = true; m.receiveShadow = true; m.userData.solid = true;
  const g = new THREE.Group(); g.add(m); return g;
}

export function buildFloor(o) {
  const w = o.width || 40, d = o.depth || 40;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), stdMat(o.color || '#141416', { rough: 0.55, metal: 0.1 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true; m.userData.solid = true;
  const g = new THREE.Group(); g.add(m); return g;
}

// ---------- Fixtures ----------
// Structuur: root (positie/rotatie) → mount (omgekeerd bij hangen) → base + yoke(pan) → head(tilt) → emitter
// De modellen zijn per soort uitgewerkt (voet met display en handgrepen, beugel, kop met koelribben,
// lensring, LED-punten) en worden daarna geschaald naar de echte afmetingen uit de bibliotheek.
const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
// Taps toelopen langs Y: onderkant (achterkant van de kop) smaller dan de voorkant
function taper(geo, y0, y1, s0, s1) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, Math.min(1, (p.getY(i) - y0) / (y1 - y0 || 1)));
    const sc = s0 + (s1 - s0) * t;
    p.setX(i, p.getX(i) * sc); p.setZ(i, p.getZ(i) * sc);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
const METAL = () => stdMat('#2e3036', { rough: 0.35, metal: 0.8 });
const GLASS = () => stdMat('#0a0c10', { rough: 0.08, metal: 0.2 });
const DISPLAY = () => stdMat('#0d1a24', { rough: 0.2, metal: 0.1, emissive: '#0a2a3a' });

function ledDots(parent, lensMat, radius, y, rings = 2, add) {
  // LED-punten op het front (één InstancedMesh, zelfde kleur als de lens)
  const pts = [[0, 0]];
  for (let r = 1; r <= rings; r++) { const n = r * 6; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([Math.cos(a) * radius * (r / (rings + 0.4)), Math.sin(a) * radius * (r / (rings + 0.4))]); } }
  const dot = new THREE.CylinderGeometry(radius / (rings * 3.2), radius / (rings * 3.2), 0.006, 12);
  const inst = new THREE.InstancedMesh(dot, lensMat, pts.length);
  const m = new THREE.Matrix4();
  pts.forEach(([x, z], i) => { m.makeTranslation(x, y + 0.004, z); inst.setMatrixAt(i, m); });
  parent.add(inst);
  return inst;
}

function fins(add, parent, r, y0, y1, n, mat) {
  for (let i = 0; i < n; i++) add(parent, new THREE.TorusGeometry(r, 0.006, 6, 28).rotateX(Math.PI / 2), mat, [0, y0 + ((y1 - y0) * i) / Math.max(1, n - 1), 0]);
}

function mergeByMaterial(node, keepMat) {
  const groups = new Map();
  for (const c of [...node.children]) {
    if (!c.isMesh || c.isInstancedMesh || c.material === keepMat) continue;
    c.updateMatrix();
    const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
    g.applyMatrix4(c.matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!groups.has(c.material)) groups.set(c.material, []);
    groups.get(c.material).push(g);
    node.remove(c);
    c.geometry.dispose();
  }
  for (const [mat, list] of groups) {
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = true; m.receiveShadow = false;
    node.add(m);
  }
}

// Fixture met het echte 3D-model van de fabrikant (GDTF). Geeft null als dat (nog) niet kan.
function buildFixtureGdtf(o, type) {
  const tree = type.gdtfTree;
  if (!tree || !modelsReady(tree)) return null;
  const t = buildGdtfTree(tree);
  if (!t.beam) return null;
  const root = new THREE.Group();
  const mount = new THREE.Group();
  root.add(mount);
  if (o.hang !== false) mount.rotation.z = Math.PI;
  // GDTF (Z-boven, hangend, bundel naar -Z) → RigView (Y-boven, bundel naar +Y)
  const wrap = new THREE.Group();
  wrap.rotation.x = Math.PI / 2;
  wrap.add(t.root);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
  // lensvlak bij de bundel, zodat de lens oplicht
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.07, 32), lensMat);
  lens.rotation.x = Math.PI; // vlak kijkt naar -Z (de bundelrichting)
  lens.position.z = -0.002;
  t.beam.add(lens);
  const emitter = new THREE.Object3D();
  emitter.rotation.x = -Math.PI / 2; // +Y van de emitter = -Z van GDTF
  t.beam.add(emitter);
  const moving = isMoving(type) && t.pan && t.tilt;
  if (moving) {
    mount.add(wrap);
    return { root, mount, yoke: t.pan, head: t.tilt, emitter, lensMat, lensR: 0.07, meshes: [], modelScale: 1, gdtfAxes: true };
  }
  // vaste lamp: het hele model in onze kop, zodat richten op een richtpunt blijft werken
  const yoke = new THREE.Group();
  const head = new THREE.Group();
  yoke.position.y = 0.12;
  mount.add(yoke);
  yoke.add(head);
  head.add(wrap);
  return { root, mount, yoke, head, emitter, lensMat, lensR: 0.07, meshes: [], modelScale: 1 };
}

export function buildFixture(o, type) {
  const g = buildFixtureGdtf(o, type);
  if (g) return g;
  const root = new THREE.Group();
  const mount = new THREE.Group();
  root.add(mount);
  if (o.hang !== false) mount.rotation.z = Math.PI;

  const yoke = new THREE.Group();
  const head = new THREE.Group();
  const emitter = new THREE.Object3D();
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
  const body = BODY();
  const dark = BODY_DARK();
  const meshes = [];
  const add = (parent, geo, mat, pos = [0, 0, 0], rot = null) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    m.castShadow = mat !== lensMat;
    parent.add(m);
    meshes.push(m);
    return m;
  };

  let lensY = 0.2, lensR = 0.08, pivotY = 0.2, glowR = 0;
  let heads = null; // meerdere losse koppen (bar4)
  const k = type.kind;

  if (isMoving(type)) {
    const big = k === 'moving-spot' ? 1 : k === 'moving-wash' ? 1.05 : 0.85;
    const bw = 0.42 * big, bh = 0.14 * big, bd = 0.32 * big;
    // voet: afgeronde behuizing, display aan de voorkant, handgrepen opzij, ventilatieroosters
    add(mount, rbox(bw, bh, bd, 0.025), body, [0, bh / 2, 0]);
    add(mount, rbox(bw * 0.42, bh * 0.42, 0.01, 0.004), DISPLAY(), [0, bh * 0.55, bd / 2 + 0.002]);
    for (const sx of [-1, 1]) {
      add(mount, new THREE.TorusGeometry(0.045 * big, 0.009, 8, 18, Math.PI), METAL(), [sx * (bw / 2 + 0.004), bh * 0.55, 0], [0, sx * Math.PI / 2, Math.PI / 2]);
      for (let i = 0; i < 4; i++) add(mount, new THREE.BoxGeometry(0.004, bh * 0.5, 0.012), dark, [sx * (bw / 2 + 0.001), bh * 0.5, -bd * 0.3 + i * 0.03]);
    }
    add(mount, new THREE.CylinderGeometry(bw * 0.3, bw * 0.34, 0.03, 32), dark, [0, bh + 0.015, 0]);
    pivotY = bh + 0.29 * big;
    yoke.position.y = pivotY;
    mount.add(yoke);
    // beugel: afgeronde armen die naar boven iets smaller worden
    const armW = 0.055 * big, armH = 0.32 * big, span = (k === 'moving-wash' ? 0.46 : k === 'moving-beam' ? 0.34 : 0.4) * big;
    add(yoke, rbox(span + armW, 0.05, 0.16 * big, 0.015), body, [0, -pivotY + bh + 0.06, 0]);
    for (const sx of [-1, 1]) {
      add(yoke, taper(rbox(armW, armH, 0.17 * big, 0.02), -armH / 2, armH / 2, 1.1, 0.8), body, [sx * span / 2, -armH / 2 + 0.07, 0]);
      // handgreep-uitsparing en tilt-as
      add(yoke, rbox(0.006, armH * 0.38, 0.05 * big, 0.003), dark, [sx * (span / 2 + armW / 2 + 0.001), -armH * 0.42, 0]);
      add(yoke, new THREE.CylinderGeometry(0.045 * big, 0.045 * big, 0.014, 28), METAL(), [sx * (span / 2 + armW / 2 + 0.002), 0, 0], [0, 0, Math.PI / 2]);
    }
    yoke.add(head);
    // Koppen zoals echte moving heads: hoekig met afgeronde randen, iets taps naar achter,
    // een donkere achterkap met ventilatiesleuven, zijpanelen en een frontring met lens.
    const vents = (w, d, y0, y1, n) => { for (let i = 0; i < n; i++) { const y = y0 + ((y1 - y0) * i) / Math.max(1, n - 1); for (const sz of [-1, 1]) add(head, new THREE.BoxGeometry(w * 0.62, 0.008, 0.006), dark, [0, y, sz * (d / 2 + 0.001)]); } };
    if (k === 'moving-wash') {
      const hw = 0.36 * big, hl = 0.24 * big, hd = 0.34 * big;
      add(head, taper(rbox(hw, hl, hd, 0.06 * big), -hl / 2, hl / 2, 0.8, 1), body, [0, 0, 0]);
      add(head, taper(rbox(hw * 0.7, 0.07 * big, hd * 0.7, 0.03 * big), -0.035 * big, 0.035 * big, 0.85, 1), dark, [0, -hl / 2 - 0.02 * big, 0]);
      vents(hw, hd * 0.86, -hl * 0.3, hl * 0.1, 4);
      // front: afgeronde vierkante glasplaat met LED-raster en een metalen rand
      lensR = hw * 0.42; lensY = hl / 2 + 0.012;
      add(head, rbox(hw * 0.96, 0.02, hd * 0.96, 0.05 * big), METAL(), [0, hl / 2 + 0.004, 0]);
      add(head, rbox(hw * 0.88, 0.012, hd * 0.88, 0.045 * big), GLASS(), [0, lensY - 0.002, 0]);
      ledDots(head, lensMat, lensR, lensY + 0.002, 3, add);
    } else if (k === 'moving-beam') {
      const hw = 0.24 * big, hl = 0.36 * big, hd = 0.22 * big;
      add(head, taper(rbox(hw, hl, hd, 0.045 * big), -hl / 2, hl / 2, 0.72, 1), body, [0, 0.02, 0]);
      add(head, taper(rbox(hw * 0.66, 0.08 * big, hd * 0.66, 0.025 * big), -0.04 * big, 0.04 * big, 0.8, 1), dark, [0, 0.02 - hl / 2 - 0.03 * big, 0]);
      vents(hw, hd, -hl * 0.3, hl * 0.05, 5);
      // grote frontlens in een diepe ring (typisch voor beams)
      add(head, new THREE.CylinderGeometry(hw * 0.46, hw * 0.48, 0.06 * big, 36), dark, [0, hl / 2 + 0.05 * big, 0]);
      lensR = 0.075 * big; lensY = hl / 2 + 0.085 * big;
      add(head, new THREE.TorusGeometry(hw * 0.44, 0.012, 10, 40).rotateX(Math.PI / 2), METAL(), [0, lensY - 0.004, 0]);
      add(head, new THREE.CylinderGeometry(hw * 0.42, hw * 0.42, 0.006, 36), GLASS(), [0, lensY - 0.006, 0]);
      add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 32), lensMat, [0, lensY, 0]);
    } else {
      // spot/profiel: langwerpige kop met lenstubus aan de voorkant
      const hw = 0.3 * big, hl = 0.46 * big, hd = 0.27 * big;
      add(head, taper(rbox(hw, hl, hd, 0.055 * big), -hl / 2, hl / 2, 0.78, 1), body, [0, 0.02, 0]);
      add(head, taper(rbox(hw * 0.7, 0.08 * big, hd * 0.7, 0.03 * big), -0.04 * big, 0.04 * big, 0.8, 1), dark, [0, 0.02 - hl / 2 - 0.035 * big, 0]);
      vents(hw, hd, -hl * 0.32, -hl * 0.02, 5);
      // frontring + lenstubus
      add(head, new THREE.CylinderGeometry(hw * 0.44, hw * 0.47, 0.07 * big, 40), dark, [0, hl / 2 + 0.055 * big, 0]);
      lensR = 0.1 * big; lensY = hl / 2 + 0.095 * big;
      add(head, new THREE.TorusGeometry(hw * 0.43, 0.012, 10, 44).rotateX(Math.PI / 2), METAL(), [0, lensY - 0.004, 0]);
      add(head, new THREE.CylinderGeometry(hw * 0.41, hw * 0.41, 0.006, 40), GLASS(), [0, lensY - 0.006, 0]);
      add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 40), lensMat, [0, lensY, 0]);
    }
  } else if (type.shape === 'strip') {
    // LED-strip in aluminium profiel (zaal-ledstrips langs balkon, plafond, trap): echte lengte per strip
    // (o.length in m, anders de bibliotheekmaat). Licht komt uit de hele melkwitte strook.
    const L = Math.max(0.2, +o.length || (type.physical?.width || 2000) / 1000);
    pivotY = 0.012; yoke.position.y = pivotY; mount.add(yoke); yoke.add(head);
    add(head, rbox(L, 0.018, 0.05, 0.004), METAL(), [0, -0.009, 0]);
    lensY = 0.002; lensR = 0.01;
    add(head, new THREE.BoxGeometry(L - 0.01, 0.006, 0.04), lensMat, [0, lensY, 0]);
    for (const sx of [-1, 1]) add(head, new THREE.BoxGeometry(0.008, 0.02, 0.052), dark, [sx * L / 2, -0.008, 0]);
  } else if (type.shape === 'bar4') {
    // Balk met 4 losse spotjes (Ayra Compar Kit JR, handleiding: 606 × 97 × 214 mm):
    // klem in het midden, platte balk met display. Elk spotje hangt in een eigen U-beugeltje en is een
    // eigen kop met eigen richting, bundel en kleur (zie heads[] hieronder).
    add(mount, new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12), METAL(), [0, 0.025, 0]);
    const L = 0.606, D = 0.097, barH = 0.045;
    add(mount, rbox(L, barH, D, 0.012), body, [0, 0.05 + barH / 2, 0]);
    add(mount, rbox(0.1, barH * 0.5, 0.004, 0.003), DISPLAY(), [0, 0.05 + barH / 2, D / 2 + 0.002]);
    for (const sx of [-1, 1]) add(mount, rbox(0.006, barH * 0.6, D * 0.9, 0.002), dark, [sx * (L / 2 + 0.002), 0.05 + barH / 2, 0]);
    pivotY = 0.05 + barH + 0.06;
    const r = 0.042, len = 0.085;
    lensY = len / 2 + 0.006; lensR = 0.03;
    heads = [];
    [-0.225, -0.075, 0.075, 0.225].forEach((x, idx) => {
      const hy = idx === 0 ? yoke : new THREE.Group();
      const hh = idx === 0 ? head : new THREE.Group();
      const lm = idx === 0 ? lensMat : new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
      hy.position.set(x, pivotY, 0);
      mount.add(hy); hy.add(hh);
      // U-beugeltje vanaf de balk (draait mee met pan), kop kantelt erin (tilt)
      for (const s of [-1, 1]) add(hy, rbox(0.008, 0.07, 0.022, 0.003), dark, [s * (r + 0.008), -0.035, 0]);
      add(hy, new THREE.CylinderGeometry(0.01, 0.01, 0.006, 12), METAL(), [r + 0.013, 0, 0], [0, 0, Math.PI / 2]);
      add(hh, new THREE.CylinderGeometry(r, r * 0.92, len, 28), body, [0, 0, 0]);
      for (let i = 0; i < 3; i++) add(hh, new THREE.TorusGeometry(r * 1.02, 0.005, 6, 28).rotateX(Math.PI / 2), dark, [0, -len / 2 + 0.01 + i * 0.014, 0]);
      add(hh, new THREE.TorusGeometry(r, 0.006, 8, 28).rotateX(Math.PI / 2), METAL(), [0, len / 2, 0]);
      add(hh, new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.006, 28), GLASS(), [0, len / 2 + 0.002, 0]);
      add(hh, new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.006, 24), lm, [0, len / 2 + 0.005, 0]);
      if (idx === 0) { heads.push({ yoke, head, emitter, lensMat, lensR }); return; }
      const em = new THREE.Object3D(); em.position.y = lensY + 0.006; hh.add(em);
      mergeByMaterial(hy, lm); mergeByMaterial(hh, lm);
      heads.push({ yoke: hy, head: hh, emitter: em, lensMat: lm, lensR });
    });
  } else if (type.shape === 'pixbar') {
    // LED-bar met losse cellen (bv. 8 cellen × 3 leds): één balk in een beugel, elke cel is een eigen
    // lichtbron met eigen kleur en bundel (heads[]); de cellen delen de richting van de balk.
    const n = Math.max(1, type.cells || 8), per = Math.max(1, type.ledsPerCell || 3);
    const W = 1.0, len = 0.11, hgt = 0.09;
    add(mount, new THREE.CylinderGeometry(0.022, 0.022, 0.07, 12), METAL(), [0, 0.035, 0]);
    add(mount, rbox(0.07, 0.03, 0.05, 0.008), dark, [0, 0.075, 0]);
    pivotY = 0.24; yoke.position.y = pivotY; mount.add(yoke);
    const beugel = W + 0.1;
    add(yoke, rbox(beugel, 0.025, 0.045, 0.006), dark, [0, -pivotY + 0.1, 0]);
    for (const sx of [-1, 1]) {
      add(yoke, rbox(0.02, pivotY - 0.09, 0.045, 0.006), dark, [sx * beugel / 2, -(pivotY - 0.09) / 2 + 0.01, 0]);
      add(yoke, new THREE.CylinderGeometry(0.022, 0.022, 0.02, 16), METAL(), [sx * (beugel / 2 + 0.014), 0, 0], [0, 0, Math.PI / 2]);
    }
    yoke.add(head);
    add(head, rbox(W, len, hgt, 0.012), body, [0, 0, 0]);
    lensY = len / 2 + 0.006;
    const cw = W / n, ledR = Math.min(cw / per, hgt) * 0.36;
    lensR = Math.min(cw, hgt) * 0.45;
    glowR = cw * 0.9; // gloed per cel niet breder dan de cel zelf: de 3 leds per cel blijven los te zien
    // dunne scheidingsrichels tussen de cellen
    for (let i = 1; i < n; i++) add(head, new THREE.BoxGeometry(0.004, 0.008, hgt * 0.8), dark, [-W / 2 + cw * i, lensY - 0.002, 0]);
    heads = [];
    for (let c = 0; c < n; c++) {
      const cx = -W / 2 + cw * (c + 0.5);
      const lm = c === 0 ? lensMat : new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
      for (let j = 0; j < per; j++) add(head, new THREE.CylinderGeometry(ledR, ledR, 0.01, 16), lm, [cx + (j - (per - 1) / 2) * (cw / per), lensY, 0]);
      if (c === 0) { emitter.position.x = cx; heads.push({ yoke, head, emitter, lensMat, lensR }); continue; }
      const em = new THREE.Object3D(); em.position.set(cx, lensY + 0.006, 0); head.add(em);
      heads.push({ yoke, head, emitter: em, lensMat: lm, lensR });
    }
  } else {
    // conventioneel/LED: klem + beugel + behuizing
    add(mount, new THREE.CylinderGeometry(0.022, 0.022, 0.07, 12), METAL(), [0, 0.035, 0]);
    add(mount, rbox(0.07, 0.03, 0.05, 0.008), dark, [0, 0.075, 0]);
    let len = 0.32, r = 0.12;
    if (k === 'profile') { len = 0.62; r = 0.1; }
    if (k === 'fresnel') { len = 0.3; r = 0.15; }
    if (k === 'led-par') { len = 0.14; r = 0.14; }
    if (k === 'par') { len = 0.4; r = 0.12; }
    if (k === 'house') { len = 0.16; r = 0.11; }
    if (k === 'led-bar' || k === 'blinder' || k === 'strobe' || k === 'flood') { len = 0.12; r = 0.1; }
    pivotY = Math.max(r, 0.12) + 0.12;
    yoke.position.y = pivotY;
    mount.add(yoke);
    const wide = (k === 'led-bar') ? 1.0 : (k === 'blinder' ? 0.55 : (k === 'strobe' ? 0.5 : (k === 'flood' ? 0.4 : 0)));
    const beugel = wide ? wide + 0.1 : r * 2 + 0.08;
    add(yoke, rbox(beugel, 0.025, 0.045, 0.006), dark, [0, -pivotY + 0.1, 0]);
    for (const sx of [-1, 1]) {
      add(yoke, rbox(0.02, pivotY - 0.09, 0.045, 0.006), dark, [sx * beugel / 2, -(pivotY - 0.09) / 2 + 0.01, 0]);
      add(yoke, new THREE.CylinderGeometry(0.022, 0.022, 0.02, 16), METAL(), [sx * (beugel / 2 + 0.014), 0, 0], [0, 0, Math.PI / 2]);
    }
    yoke.add(head);
    if (wide) {
      const hgt = k === 'led-bar' ? 0.1 : k === 'flood' ? 0.32 : 0.24;
      add(head, rbox(wide, len, hgt, 0.015), body, [0, 0, 0]);
      lensY = len / 2 + 0.006; lensR = Math.min(wide, hgt) * 0.45;
      if (k === 'blinder') {
        for (const x of [-0.13, 0.13]) {
          add(head, new THREE.CylinderGeometry(0.11, 0.08, 0.05, 32, 1, true), METAL(), [x, lensY - 0.02, 0]);
          add(head, new THREE.CylinderGeometry(0.1, 0.1, 0.01, 32), lensMat, [x, lensY, 0]);
        }
      } else if (k === 'led-bar') {
        const cells = 8;
        for (let i = 0; i < cells; i++) add(head, new THREE.CylinderGeometry(0.03, 0.03, 0.01, 16), lensMat, [-wide / 2 + wide / cells * (i + 0.5), lensY, 0]);
      } else {
        add(head, new THREE.BoxGeometry(wide * 0.94, 0.01, hgt * 0.7), lensMat, [0, lensY, 0]);
      }
    } else {
      add(head, new THREE.CylinderGeometry(r, r * 0.95, len, 36), body, [0, 0, 0]);
      if (k === 'profile') {
        // body + lensbuis + shutters + zoomknoppen
        add(head, new THREE.CylinderGeometry(0.075, 0.08, 0.24, 28), body, [0, len / 2 + 0.12, 0]);
        add(head, new THREE.TorusGeometry(0.08, 0.008, 8, 28).rotateX(Math.PI / 2), METAL(), [0, len / 2 + 0.24, 0]);
        for (let i = 0; i < 4; i++) add(head, new THREE.BoxGeometry(0.018, 0.03, 0.05), METAL(), [Math.cos(i * Math.PI / 2) * 0.12, len / 2 - 0.06, Math.sin(i * Math.PI / 2) * 0.12]);
        add(head, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 12), METAL(), [0.1, len / 2 + 0.06, 0], [0, 0, Math.PI / 2]);
        lensY = len / 2 + 0.245; lensR = 0.068;
        add(head, rbox(0.26, 0.1, 0.24, 0.02), dark, [0, -len / 2 + 0.12, 0]);
        add(head, new THREE.TorusGeometry(0.11, 0.008, 8, 32).rotateX(Math.PI / 2), METAL(), [0, len / 2 - 0.02, 0]);
      } else {
        lensY = len / 2 + 0.006; lensR = r * 0.85;
        // voorrand + gelframe-houder
        add(head, new THREE.TorusGeometry(r * 1.0, 0.012, 8, 36).rotateX(Math.PI / 2), METAL(), [0, len / 2, 0]);
        if (k === 'par' || k === 'fresnel') add(head, new THREE.BoxGeometry(r * 2.3, 0.01, r * 2.3), dark, [0, len / 2 + 0.02, 0]);
        if (k === 'led-par') fins(add, head, r * 1.02, -len / 2 + 0.02, len / 4, 4, dark);
        else add(head, new THREE.SphereGeometry(r * 0.95, 28, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), body, [0, -len / 2, 0]);
      }
      if (k === 'led-par') { add(head, new THREE.CylinderGeometry(lensR, lensR, 0.008, 36), GLASS(), [0, lensY - 0.002, 0]); ledDots(head, lensMat, lensR * 0.95, lensY, 3, add); }
      else add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 32), lensMat, [0, lensY, 0]);
    }
  }

  emitter.position.y = lensY + 0.006;
  head.add(emitter);

  // Prestaties: per onderdeel (voet/beugel/kop) alle stukjes met hetzelfde materiaal samenvoegen
  // tot één mesh → veel minder tekenopdrachten voor de grafische kaart.
  for (const node of [mount, yoke, head]) mergeByMaterial(node, lensMat);

  // Op ware grootte: schaal het model naar de afmetingen uit de bibliotheek (mm)
  let modelScale = 1;
  const ph = type.physical;
  const dims = ph ? [ph.width, ph.height, ph.depth].filter((x) => x > 20) : [];
  // balken: de opgegeven breedte is die van de balk zelf, zonder de beugel eromheen
  // (anders werd een balk van 1 m maar ±87 cm getekend)
  const barLike = k === 'led-bar' && type.shape !== 'strip' && type.shape !== 'bar4';
  if (dims.length && barLike) {
    const box = new THREE.Box3().setFromObject(head);
    const w = box.getSize(new THREE.Vector3()).x;
    if (w > 0.01) modelScale = Math.max(0.25, Math.min(4, (ph.width || Math.max(...dims)) / 1000 / w));
    mount.scale.setScalar(modelScale);
  } else if (dims.length && type.shape !== 'strip') {
    const box = new THREE.Box3().setFromObject(mount);
    const size = box.getSize(new THREE.Vector3());
    const modelMax = Math.max(size.x, size.y, size.z);
    const realMax = Math.max(...dims) / 1000;
    if (modelMax > 0.01) modelScale = Math.max(0.25, Math.min(4, realMax / modelMax));
    mount.scale.setScalar(modelScale);
  }

  return { root, mount, yoke, head, emitter, lensMat, lensR, glowR, meshes, modelScale, heads };
}

// Tribune: oplopende rijen met stoelen (stoelen als één InstancedMesh → licht voor de grafische kaart).
// Rij 1 staat op de positie van het object; volgende rijen naar achter (+z) en hoger.
export function buildSeating(o) {
  const W = o.width || 14, rows = Math.max(1, Math.round(o.rows || 10)), rd = o.rowDepth || 0.9, rise = o.rise ?? 0.15;
  const sw = o.seatWidth || 0.55, aisle = o.aisle ?? 1.2;
  const g = new THREE.Group();
  // treden
  const stepGeos = [];
  for (let i = 0; i < rows; i++) {
    const hgt = Math.max(0.02, i * rise + 0.02);
    const b = new THREE.BoxGeometry(W, hgt, rd);
    b.translate(0, hgt / 2, i * rd + rd / 2);
    stepGeos.push(b);
  }
  const steps = new THREE.Mesh(mergeGeometries(stepGeos), stdMat('#1d1d21', { rough: 0.95 }));
  steps.receiveShadow = true; steps.userData.solid = true;
  g.add(steps);
  // stoelen
  const seatG = mergeGeometries([
    new THREE.BoxGeometry(sw * 0.86, 0.08, 0.45).translate(0, 0.45, -0.02),
    new THREE.BoxGeometry(sw * 0.86, 0.5, 0.07).translate(0, 0.72, 0.22).rotateX(0),
    new THREE.BoxGeometry(0.05, 0.45, 0.4).translate(-sw * 0.45, 0.225, 0),
    new THREE.BoxGeometry(0.05, 0.45, 0.4).translate(sw * 0.45, 0.225, 0),
  ]);
  const perSide = Math.max(1, Math.floor(((W - aisle) / 2) / sw));
  const xs = [];
  for (let k = 0; k < perSide; k++) { const x = aisle / 2 + sw / 2 + k * sw; xs.push(x, -x); }
  const inst = new THREE.InstancedMesh(seatG, stdMat(o.color || '#5a1f24', { rough: 0.85 }), xs.length * rows);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < rows; i++) for (const x of xs) { m.makeTranslation(x, i * rise + 0.02, i * rd + rd * 0.5); inst.setMatrixAt(n++, m); }
  inst.instanceMatrix.needsUpdate = true;
  inst.receiveShadow = true;
  g.add(inst);
  g.userData.seatCount = n;
  return g;
}

export const builders = {
  seating: buildSeating,
  model: buildModel,
  truss: buildTruss, pipe: buildPipe, stage: buildStage, box: buildBox,
  wall: buildWall, screen: buildScreen, person: buildPerson, prop: makePropBuilder(stdMat), floor: buildFloor,
};
