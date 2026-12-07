// Bouwt 3D-modellen voor scène-objecten en fixtures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isMoving } from '../core/library.js';

const matCache = new Map();
export function stdMat(color, { rough = 0.7, metal = 0.0, emissive = null } = {}) {
  const key = `${color}|${rough}|${metal}|${emissive}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (emissive) { m.emissive = new THREE.Color(emissive); }
  matCache.set(key, m);
  return m;
}

const BODY = () => stdMat('#1c1d21', { rough: 0.45, metal: 0.35 });
const BODY_DARK = () => stdMat('#121316', { rough: 0.55, metal: 0.25 });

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
export function buildFixture(o, type) {
  const root = new THREE.Group();
  const mount = new THREE.Group();
  root.add(mount);
  if (o.hang !== false) mount.rotation.z = Math.PI;

  const yoke = new THREE.Group();
  const head = new THREE.Group();
  const emitter = new THREE.Object3D();
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: false });
  const body = BODY();
  const meshes = [];
  const add = (parent, geo, mat, pos = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.castShadow = mat !== lensMat;
    parent.add(m);
    meshes.push(m);
    return m;
  };

  let lensY = 0.2, lensR = 0.08, pivotY = 0.2;
  const k = type.kind;

  if (isMoving(type)) {
    const big = k === 'moving-spot' ? 1 : k === 'moving-wash' ? 1.05 : 0.85;
    const bw = 0.42 * big, bh = 0.13 * big, bd = 0.32 * big;
    add(mount, new THREE.BoxGeometry(bw, bh, bd), body, [0, bh / 2, 0]);
    add(mount, new THREE.BoxGeometry(bw * 0.7, 0.012, bd * 0.4), BODY_DARK(), [0, bh + 0.006, bd * 0.3]);
    pivotY = bh + 0.27 * big;
    yoke.position.y = pivotY;
    mount.add(yoke);
    // yoke-armen
    const armW = 0.05 * big, armH = 0.3 * big, span = 0.36 * big;
    add(yoke, new THREE.BoxGeometry(span + armW, 0.05, 0.14 * big), body, [0, -pivotY + bh + 0.04, 0]);
    add(yoke, new THREE.BoxGeometry(armW, armH, 0.14 * big), body, [-span / 2, -armH / 2 + 0.06, 0]);
    add(yoke, new THREE.BoxGeometry(armW, armH, 0.14 * big), body, [span / 2, -armH / 2 + 0.06, 0]);
    yoke.add(head);
    if (k === 'moving-wash') {
      const hl = 0.3 * big;
      add(head, new THREE.CylinderGeometry(0.17 * big, 0.14 * big, hl, 24), body, [0, 0.02, 0]);
      lensR = 0.15 * big; lensY = hl / 2 + 0.025;
      add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 32), lensMat, [0, lensY, 0]);
    } else if (k === 'moving-beam') {
      const hl = 0.34 * big;
      add(head, new THREE.CylinderGeometry(0.11 * big, 0.13 * big, hl, 20), body, [0, 0.02, 0]);
      lensR = 0.06 * big; lensY = hl / 2 + 0.025;
      add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 24), lensMat, [0, lensY, 0]);
    } else {
      const hl = 0.42 * big;
      add(head, new THREE.CylinderGeometry(0.135 * big, 0.12 * big, hl, 24), body, [0, 0.03, 0]);
      add(head, new THREE.CylinderGeometry(0.1 * big, 0.12 * big, 0.06, 24), BODY_DARK(), [0, hl / 2 + 0.05, 0]);
      lensR = 0.09 * big; lensY = hl / 2 + 0.085;
      add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 24), lensMat, [0, lensY, 0]);
    }
  } else {
    // conventioneel: klem + beugel + body
    add(mount, cyl(0.025, 0.08), BODY_DARK(), [0, 0.04, 0]);
    let len = 0.32, r = 0.12, beugel = 0.3;
    if (k === 'profile') { len = 0.62; r = 0.1; }
    if (k === 'fresnel') { len = 0.32; r = 0.15; }
    if (k === 'led-par') { len = 0.16; r = 0.14; }
    if (k === 'par') { len = 0.38; r = 0.12; }
    if (k === 'led-bar' || k === 'blinder' || k === 'strobe') { len = 0.14; r = 0.1; }
    pivotY = Math.max(r, 0.12) + 0.1;
    yoke.position.y = pivotY;
    mount.add(yoke);
    const wide = (k === 'led-bar') ? 1.0 : (k === 'blinder' ? 0.55 : (k === 'strobe' ? 0.5 : 0));
    beugel = wide ? wide + 0.1 : r * 2 + 0.08;
    add(yoke, new THREE.BoxGeometry(beugel, 0.025, 0.04), BODY_DARK(), [0, -pivotY + 0.09, 0]);
    add(yoke, new THREE.BoxGeometry(0.02, pivotY - 0.08, 0.04), BODY_DARK(), [-beugel / 2, -(pivotY - 0.08) / 2 + 0.01, 0]);
    add(yoke, new THREE.BoxGeometry(0.02, pivotY - 0.08, 0.04), BODY_DARK(), [beugel / 2, -(pivotY - 0.08) / 2 + 0.01, 0]);
    yoke.add(head);
    if (wide) {
      const hgt = k === 'led-bar' ? 0.1 : 0.24;
      add(head, new THREE.BoxGeometry(wide, len, hgt), body, [0, 0, 0]);
      lensY = len / 2 + 0.006; lensR = Math.min(wide, hgt) * 0.45;
      if (k === 'blinder') {
        add(head, new THREE.CylinderGeometry(0.1, 0.1, 0.01, 24), lensMat, [-0.13, lensY, 0]);
        add(head, new THREE.CylinderGeometry(0.1, 0.1, 0.01, 24), lensMat, [0.13, lensY, 0]);
      } else {
        add(head, new THREE.BoxGeometry(wide * 0.94, 0.01, hgt * 0.7), lensMat, [0, lensY, 0]);
      }
    } else {
      add(head, new THREE.CylinderGeometry(r, r * 0.95, len, 24), body, [0, 0, 0]);
      if (k === 'profile') {
        add(head, new THREE.CylinderGeometry(0.075, 0.075, 0.22, 20), body, [0, len / 2 + 0.11, 0]);
        lensY = len / 2 + 0.225; lensR = 0.065;
        add(head, new THREE.BoxGeometry(0.26, 0.05, 0.26), BODY_DARK(), [0, -len / 2 + 0.15, 0]);
      } else {
        lensY = len / 2 + 0.006; lensR = r * 0.85;
      }
      add(head, new THREE.CylinderGeometry(lensR, lensR, 0.01, 24), lensMat, [0, lensY, 0]);
    }
  }

  emitter.position.y = lensY + 0.006;
  head.add(emitter);

  // lens-gloed
  return { root, mount, yoke, head, emitter, lensMat, lensR, meshes };
}

export const builders = {
  truss: buildTruss, pipe: buildPipe, stage: buildStage, box: buildBox,
  wall: buildWall, screen: buildScreen, person: buildPerson, floor: buildFloor,
};
