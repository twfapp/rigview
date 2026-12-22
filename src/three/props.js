// RigView – 3D-modellen van instrumenten en podiumspullen (objecttype 'prop'), op ware grootte.
// Oorsprong = midden op de vloer, voorkant naar +z (de zaal). Per materiaal samengevoegd tot één mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { propDef } from '../core/props.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// verzamelt onderdelen per materiaal
function kit(stdMat) {
  const parts = new Map();
  const put = (g, mat, at, rot) => {
    if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    if (at) g.translate(...at);
    const n = g.index ? g.toNonIndexed() : g;
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(n);
  };
  const k = {
    put,
    box: (w, h, d, at, mat, rot) => put(new THREE.BoxGeometry(w, h, d), mat, at, rot),
    cyl: (r0, r1, h, at, mat, rot, seg = 14) => put(new THREE.CylinderGeometry(r0, r1, h, seg), mat, at, rot),
    ball: (r, at, mat) => put(new THREE.SphereGeometry(r, 12, 8), mat, at),
    rod: (a, b, r, mat) => { // buis tussen twee punten
      const dir = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, dir.length(), 8);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()));
      put(g, mat, a.clone().add(b).multiplyScalar(0.5).toArray());
    },
    // plat vlak met dikte: vorm in (x, z), van y0 omhoog
    slab: (shape, y0, h, mat) => { const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 10 }); g.rotateX(Math.PI / 2); g.translate(0, y0 + h, 0); put(g, mat); },
    done: (extra) => {
      const g = new THREE.Group();
      for (const [mat, list] of parts) {
        const m = new THREE.Mesh(mergeGeometries(list), mat);
        list.forEach((x) => x.dispose());
        m.castShadow = true; m.receiveShadow = true; m.userData.solid = true;
        g.add(m);
      }
      if (extra) g.add(extra);
      return g;
    },
    m: {
      black: stdMat('#101114', { rough: 0.55, metal: 0.1 }), metal: stdMat('#8d929b', { rough: 0.35, metal: 0.85 }), dark: stdMat('#24262b', { rough: 0.5, metal: 0.6 }),
      gold: stdMat('#b08a3e', { rough: 0.35, metal: 0.8 }), ivory: stdMat('#eeeae0', { rough: 0.35 }), wood: stdMat('#4b2f1d', { rough: 0.6 }), grille: stdMat('#3a3a3c', { rough: 0.95 }),
      brass: stdMat('#c7a24a', { rough: 0.3, metal: 0.9 }), skin: stdMat('#e7e4dc', { rough: 0.7 }),
    },
  };
  return k;
}

// klavier van 88 toetsen langs z (lengte len) of langs x
function keyboard(k, len, at, along = 'x') {
  const n = 52, w = len / n, [x, y, z] = at;
  const b = (u, uw, h, d, off, mat) => (along === 'x' ? k.box(uw, h, d, [x + u, y, z + off], mat) : k.box(d, h, uw, [x - off, y, z + u], mat));
  b(0, len, 0.02, 0.14, 0, k.m.ivory);
  for (let i = 0; i < n - 1; i++) if (![1, 4].includes(i % 7)) b(-len / 2 + (i + 1) * w, w * 0.55, 0.045, 0.09, -0.025, k.m.black);
}

// omtrek van de vleugel in (x, z): klavier bij -x, rechte kant (bas, scharnier) bij -z, bolle kant naar de zaal
export function grandOutline(L = 2.1, W = 1.5, inset = 0) {
  const s = new THREE.Shape(), i = inset, x0 = -L / 2 + i, x1 = L / 2 - i, z0 = -W / 2 + i, z1 = W / 2 - i;
  s.moveTo(x0, z0); s.lineTo(x1 - 0.25, z0);
  s.bezierCurveTo(x1 + 0.02, z0, x1 + 0.02, z0 + 0.62, x1 - 0.28, z0 + 0.66);
  s.bezierCurveTo(x1 - 0.75, z0 + 0.72, x1 - 0.72, z1, x1 - 1.25, z1);
  s.lineTo(x0, z1); s.closePath();
  return s;
}

function grand(k, mat) {
  const L = 2.1, W = 1.5;
  // kast: bodem, rand (open bovenkant), gouden frame en snaren
  const body = grandOutline(L, W);
  k.slab(body, 0.64, 0.05, mat);
  const rim = grandOutline(L, W); rim.holes.push(grandOutline(L, W, 0.045)); k.slab(rim, 0.69, 0.30, mat);
  k.slab(grandOutline(L, W, 0.05), 0.80, 0.02, k.m.gold);
  for (let i = 0; i < 16; i++) { const z = -0.62 + i * 0.075, len = i < 8 ? 1.5 - i * 0.02 : 1.35 - (i - 8) * 0.12; k.box(len, 0.004, 0.004, [-0.6 + len / 2, 0.835, z], k.m.metal); }
  // klavier aan de linkerkant, met blokken en lessenaar
  k.box(0.30, 0.06, W, [-L / 2 - 0.1, 0.66, 0], mat);
  for (const s of [-1, 1]) k.box(0.28, 0.16, 0.11, [-L / 2 - 0.09, 0.75, s * (W / 2 - 0.055)], mat);
  keyboard(k, 1.23, [-L / 2 - 0.13, 0.715, 0], 'z');
  k.box(0.02, 0.22, 0.7, [-L / 2 + 0.25, 1.1, 0], mat, [0, 0, -0.3 * -1]);
  // klep: scharniert langs de rechte kant (-z) en staat open naar de zaal (+z)
  const lid = new THREE.ExtrudeGeometry(grandOutline(L, W), { depth: 0.022, bevelEnabled: false, curveSegments: 10 });
  lid.rotateX(Math.PI / 2); lid.translate(0, 0.022, W / 2);
  const a = 0.60; lid.rotateX(-a); lid.translate(0, 0.995, -W / 2);
  k.put(lid, mat);
  const hz = 1.05; k.rod(V(-0.35, 0.95, W / 2 - 0.08), V(-0.35, 0.995 + Math.sin(a) * hz, -W / 2 + Math.cos(a) * hz), 0.011, mat);
  // poten met wielen en de pedaallier
  for (const [x, z] of [[-L / 2 + 0.16, -W / 2 + 0.14], [-L / 2 + 0.16, W / 2 - 0.14], [L / 2 - 0.32, -W / 2 + 0.3]]) {
    k.cyl(0.07, 0.042, 0.58, [x, 0.35, z], mat); k.cyl(0.032, 0.032, 0.03, [x, 0.032, z], k.m.brass, [Math.PI / 2, 0, 0]);
  }
  for (const s of [-1, 1]) k.box(0.03, 0.52, 0.03, [-L / 2 + 0.12, 0.38, s * 0.08], mat);
  k.box(0.1, 0.05, 0.28, [-L / 2 + 0.12, 0.11, 0], mat);
  for (const z of [-0.07, 0, 0.07]) k.box(0.13, 0.012, 0.025, [-L / 2 + 0.02, 0.09, z], k.m.brass);
}

function upright(k, mat) {
  k.box(1.5, 1.2, 0.34, [0, 0.6, -0.14], mat);
  k.box(1.5, 0.07, 0.3, [0, 0.66, 0.16], mat);
  keyboard(k, 1.23, [0, 0.71, 0.2]);
  for (const s of [-1, 1]) { k.box(0.1, 0.14, 0.28, [s * 0.69, 0.76, 0.16], mat); k.box(0.07, 0.63, 0.07, [s * 0.69, 0.315, 0.26], mat); }
}

function keys(k, mat) {
  k.box(1.35, 0.11, 0.33, [0, 0.86, 0], mat);
  keyboard(k, 1.23, [0, 0.915, 0.08]);
  for (const z of [-0.09, 0.09]) for (const s of [-1, 1]) k.rod(V(-0.42 * s, 0.02, z), V(0.42 * s, 0.8, z), 0.014, k.m.dark);
  for (const x of [-0.42, 0.42]) k.box(0.03, 0.03, 0.4, [x, 0.02, 0], k.m.dark);
}

function bench(k, mat) {
  k.box(0.6, 0.08, 0.36, [0, 0.46, 0], mat);
  for (const x of [-0.25, 0.25]) for (const z of [-0.13, 0.13]) k.cyl(0.022, 0.016, 0.42, [x, 0.21, z], mat);
}

// gitaarvorm (vooraanzicht), onderkant op y = 0
function guitarShape(kind) {
  const s = new THREE.Shape();
  if (kind === 'ac') {
    s.moveTo(0, 0); s.bezierCurveTo(0.24, 0, 0.23, 0.24, 0.135, 0.28); s.bezierCurveTo(0.11, 0.3, 0.155, 0.34, 0.145, 0.42); s.bezierCurveTo(0.13, 0.49, 0.06, 0.49, 0, 0.485);
    s.bezierCurveTo(-0.06, 0.49, -0.13, 0.49, -0.145, 0.42); s.bezierCurveTo(-0.155, 0.34, -0.11, 0.3, -0.135, 0.28); s.bezierCurveTo(-0.23, 0.24, -0.24, 0, 0, 0);
  } else {
    s.moveTo(0, 0); s.bezierCurveTo(0.2, -0.01, 0.19, 0.17, 0.125, 0.21); s.bezierCurveTo(0.11, 0.25, 0.17, 0.33, 0.13, 0.4); s.bezierCurveTo(0.1, 0.41, 0.07, 0.34, 0.035, 0.33);
    s.lineTo(-0.035, 0.33); s.bezierCurveTo(-0.07, 0.34, -0.09, 0.46, -0.14, 0.46); s.bezierCurveTo(-0.19, 0.36, -0.12, 0.27, -0.125, 0.21); s.bezierCurveTo(-0.19, 0.17, -0.2, -0.01, 0, 0);
  }
  return s;
}

function guitar(k, mat, kind) {
  const ac = kind === 'ac', thick = ac ? 0.1 : 0.045, neck = kind === 'bass' ? 0.86 : ac ? 0.62 : 0.68, bodyH = ac ? 0.485 : 0.34;
  const list = [];
  const add = (g, m) => list.push([g, m]);
  add(new THREE.ExtrudeGeometry(guitarShape(kind), { depth: thick, bevelEnabled: false, curveSegments: 10 }), mat);
  const f = thick + 0.002, nb = ac ? bodyH - 0.12 : bodyH - 0.1, top = nb + neck * 0.9;
  add(new THREE.BoxGeometry(0.052, top - nb, 0.024).translate(0, (top + nb) / 2, f + 0.004), k.m.wood);
  add(new THREE.BoxGeometry(0.075, 0.17, 0.018).translate(0, top + 0.08, f - 0.006), ac ? k.m.wood : mat);
  for (const x of [-0.05, 0.05]) for (let i = 0; i < (kind === 'bass' ? 2 : 3); i++) add(new THREE.BoxGeometry(0.03, 0.014, 0.012).translate(x, top + 0.04 + i * 0.045, f - 0.006), k.m.metal);
  if (ac) add(new THREE.CylinderGeometry(0.048, 0.048, 0.004, 24).rotateX(Math.PI / 2).translate(0, 0.315, f), k.m.black);
  else for (const y of [0.13, 0.22]) add(new THREE.BoxGeometry(0.085, 0.022, 0.012).translate(0, y, f + 0.004), k.m.black);
  add(new THREE.BoxGeometry(ac ? 0.15 : 0.08, 0.025, 0.014).translate(0, ac ? 0.13 : 0.07, f + 0.004), ac ? k.m.wood : k.m.metal);
  // achterover in de standaard
  for (const [g, m] of list) { g.rotateX(-0.2); g.translate(0, 0.14, 0.02); k.put(g, m); }
  // standaard: rugbuis met nekbeugel, draagarmen en drie poten
  const d = k.m.dark;
  k.rod(V(0, 0.1, -0.05), V(0, 0.72, -0.15), 0.011, d);
  for (const s of [-1, 1]) { k.rod(V(0, 0.16, -0.05), V(s * 0.1, 0.13, 0.0), 0.009, d); k.rod(V(s * 0.1, 0.13, 0.0), V(s * 0.1, 0.12, 0.17), 0.011, d); k.rod(V(0, 0.2, -0.05), V(s * 0.17, 0.012, 0.16), 0.01, d); }
  k.rod(V(0, 0.2, -0.05), V(0, 0.012, -0.2), 0.01, d);
}

function micStand(k, mat, boom) {
  if (boom) {
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.rod(V(0, 0.12, -0.2), V(Math.cos(a) * 0.28, 0.012, -0.2 + Math.sin(a) * 0.28), 0.01, mat); }
    k.rod(V(0, 0.1, -0.2), V(0, 1.1, -0.2), 0.011, mat);
    k.rod(V(0, 0.98, -0.42), V(0, 1.24, 0.36), 0.008, mat);
    k.rod(V(0, 1.24, 0.36), V(0, 1.18, 0.46), 0.016, k.m.dark);
  } else {
    k.cyl(0.13, 0.14, 0.025, [0, 0.013, 0], mat, null, 24);
    k.rod(V(0, 0.02, 0), V(0, 1.5, 0), 0.011, mat);
    k.rod(V(0, 1.5, 0), V(0, 1.56, -0.12), 0.015, k.m.dark);
    k.ball(0.029, [0, 1.567, -0.14], k.m.metal);
  }
}

function wedge(k, mat) {
  // schuin front naar de muzikant (-z), rug naar de zaal
  const s = new THREE.Shape(); s.moveTo(-0.21, 0); s.lineTo(0.21, 0); s.lineTo(0.21, 0.12); s.lineTo(0.04, 0.34); s.lineTo(-0.1, 0.34); s.closePath();
  const flip = (g) => g.rotateY(Math.PI / 2);
  k.put(flip(new THREE.ExtrudeGeometry(s, { depth: 0.56, bevelEnabled: false }).translate(0, 0, -0.28)), mat);
  const dy = -0.22, dx = 0.17, len = Math.hypot(dx, dy);
  const g = new THREE.BoxGeometry(len * 0.92, 0.012, 0.5); g.rotateZ(Math.atan2(dy, dx)); g.translate(0.128, 0.234, 0);
  k.put(flip(g), k.m.grille);
}

function amp(k, mat) {
  k.box(0.62, 0.5, 0.27, [0, 0.27, 0], mat);
  k.box(0.56, 0.33, 0.012, [0, 0.205, 0.137], k.m.grille);
  k.box(0.56, 0.07, 0.012, [0, 0.44, 0.137], k.m.gold);
  for (let i = 0; i < 6; i++) k.cyl(0.012, 0.012, 0.02, [-0.2 + i * 0.07, 0.44, 0.15], k.m.black, [Math.PI / 2, 0, 0]);
  k.box(0.2, 0.02, 0.03, [0, 0.53, 0], k.m.black);
}

function drums(k, mat) {
  const drum = (r, h, at, rot) => { k.cyl(r, r, h, at, mat, rot, 28); k.cyl(r * 0.97, r * 0.97, h + 0.012, at, k.m.skin, rot, 28); };
  drum(0.28, 0.42, [0, 0.29, 0.15], [Math.PI / 2, 0, 0]);
  drum(0.15, 0.2, [-0.2, 0.78, 0.12]); drum(0.165, 0.23, [0.2, 0.78, 0.12]);
  drum(0.2, 0.38, [-0.52, 0.42, -0.28]); drum(0.18, 0.14, [0.42, 0.6, -0.3]);
  for (const [x, z, y, r] of [[0.75, -0.2, 0.85, 0.18], [0.62, 0.35, 1.2, 0.21], [-0.68, 0.3, 1.18, 0.24]]) {
    k.cyl(0.02, r, 0.018, [x, y, z], k.m.brass, null, 28); k.rod(V(x, 0.02, z), V(x, y, z), 0.011, k.m.metal);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod(V(x, 0.2, z), V(x + Math.cos(a) * 0.2, 0.012, z + Math.sin(a) * 0.2), 0.009, k.m.metal); }
  }
  for (const x of [-0.17, 0.17]) k.rod(V(x * 0.4, 0.55, 0.15), V(x, 0.72, 0.12), 0.012, k.m.metal);
  for (const [cx, cz, h] of [[-0.52, -0.28, 0.4], [0.42, -0.3, 0.54]]) for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod(V(cx + Math.cos(a) * 0.17, h, cz + Math.sin(a) * 0.17), V(cx + Math.cos(a) * 0.2, 0.01, cz + Math.sin(a) * 0.2), 0.009, k.m.metal); }
  k.cyl(0.17, 0.17, 0.08, [0, 0.5, -0.62], k.m.black, null, 24); k.cyl(0.02, 0.02, 0.44, [0, 0.24, -0.62], k.m.metal);
}

export function makePropBuilder(stdMat) {
  return function buildProp(o) {
    const p = propDef(o), k = kit(stdMat);
    const mat = stdMat(o.color || p.color, { rough: ['grand', 'upright'].includes(o.style) ? 0.18 : 0.5, metal: 0.05 });
    switch (o.style) {
      case 'grand': grand(k, mat); break;
      case 'upright': upright(k, mat); break;
      case 'keys': keys(k, mat); break;
      case 'bench': bench(k, mat); break;
      case 'guitar-ac': guitar(k, mat, 'ac'); break;
      case 'guitar-el': guitar(k, mat, 'el'); break;
      case 'guitar-bass': guitar(k, mat, 'bass'); break;
      case 'drums': drums(k, mat); break;
      case 'mic': micStand(k, mat, false); break;
      case 'boom': micStand(k, mat, true); break;
      case 'amp': amp(k, mat); break;
      case 'di': k.box(0.12, 0.055, 0.14, [0, 0.03, 0], mat); k.box(0.1, 0.03, 0.004, [0, 0.03, 0.071], k.m.metal); break;
      case 'power': k.box(0.24, 0.055, 0.1, [0, 0.03, 0], mat); for (const x of [-0.07, 0, 0.07]) k.cyl(0.024, 0.024, 0.006, [x, 0.058, 0], k.m.black); break;
      case 'music':
        k.box(0.5, 0.34, 0.012, [0, 1.05, 0], mat, [-0.35, 0, 0]); k.rod(V(0, 0.15, 0), V(0, 1.0, -0.02), 0.012, mat);
        for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.rod(V(0, 0.2, 0), V(Math.cos(a) * 0.24, 0.012, Math.sin(a) * 0.24), 0.009, mat); } break;
      case 'console':
        // tafel met lichttafel; bediening aan de +z-kant (de technicus kijkt naar het toneel)
        k.box(1.4, 0.03, 0.75, [0, 0.735, 0], k.m.wood);
        for (const x of [-0.65, 0.65]) for (const z of [-0.32, 0.32]) k.box(0.04, 0.72, 0.04, [x, 0.36, z], k.m.dark);
        k.box(0.86, 0.09, 0.5, [0, 0.8, 0.03], mat, [0.08, 0, 0]);
        for (const x of [-0.21, 0.21]) k.box(0.38, 0.24, 0.02, [x, 0.98, -0.2], k.m.black, [-0.25, 0, 0]);
        for (let i = 0; i < 10; i++) k.box(0.014, 0.02, 0.03, [-0.33 + i * 0.05, 0.835, 0.17], k.m.ivory);
        break;
      default: wedge(k, mat);
    }
    const g = k.done();
    // onzichtbaar pakvak: dunne dingen (statief, gitaar) zijn dan makkelijk aan te klikken
    const pick = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, p.w), Math.max(0.12, p.h), Math.max(0.2, p.d)), new THREE.MeshBasicMaterial({ visible: false }));
    pick.position.y = Math.max(0.12, p.h) / 2; pick.userData.pickOnly = true;
    g.add(pick);
    return g;
  };
}

// Zittend persoon (pianist): zithoogte 0,5 m, kijkt naar +z, handen naar voren. Oorsprong = onder het zitvlak.
export function seatedPersonGeometry(s) {
  const cap = (a, b, r) => { const d = V(...b).sub(V(...a)), g = new THREE.CapsuleGeometry(r, d.length(), 4, 10); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); const c = V(...a).add(V(...b)).multiplyScalar(0.5); return g.translate(c.x, c.y, c.z); };
  const torso = new THREE.CapsuleGeometry(0.17, 0.42, 4, 12); torso.scale(1, 1, 0.65); torso.translate(0, 0.9, 0);
  const head = new THREE.SphereGeometry(0.11, 16, 12); head.translate(0, 1.37, 0.02);
  const parts = [torso, head];
  for (const x of [-1, 1]) parts.push(cap([x * 0.1, 0.58, 0.02], [x * 0.11, 0.56, 0.42], 0.075), cap([x * 0.11, 0.52, 0.44], [x * 0.11, 0.08, 0.46], 0.06), cap([x * 0.23, 1.08, 0], [x * 0.25, 0.82, 0.1], 0.05), cap([x * 0.25, 0.8, 0.12], [x * 0.2, 0.82, 0.38], 0.042));
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.scale(s, s, s);
  return g;
}
