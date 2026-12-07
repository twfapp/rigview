// Volumetrische lichtbundel: drie geneste kegels (buitenrand + twee binnenlagen) met een zachte,
// additieve shader. Een gobo snijdt het patroon in alle lagen, zodat je in de haze echte
// 'breakups' ziet. Daarnaast een lichtvlek (pool) op het oppervlak waar de bundel landt, met
// dezelfde gobo erin geprojecteerd — zonder dat daar een dure echte lamp voor nodig is.
import * as THREE from 'three';

let sharedGeo = null;
function geo() {
  if (sharedGeo) return sharedGeo;
  // Cilinders met as langs +Y van 0..1; de shader vormt ze om tot kegels.
  const parts = [[1.0, 0.75, 56], [0.66, 0.4, 40], [0.33, 0.3, 28]];
  const geos = parts.map(([ring, weight, seg]) => {
    const g = new THREE.CylinderGeometry(1, 1, 1, seg, 20, true);
    g.translate(0, 0.5, 0);
    const n = g.attributes.position.count;
    g.setAttribute('ring', new THREE.BufferAttribute(new Float32Array(n).fill(ring), 1));
    g.setAttribute('weight', new THREE.BufferAttribute(new Float32Array(n).fill(weight), 1));
    return g;
  });
  sharedGeo = mergeSimple(geos);
  return sharedGeo;
}

// eenvoudige merge (zonder extra import) van geïndexeerde geometrieën met gelijke attributen
function mergeSimple(list) {
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'uv', 'ring', 'weight'];
  let total = 0, idxTotal = 0;
  list.forEach((g) => { total += g.attributes.position.count; idxTotal += g.index.count; });
  for (const nm of names) {
    const size = list[0].attributes[nm].itemSize;
    const arr = new Float32Array(total * size);
    let o = 0;
    list.forEach((g) => { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; });
    out.setAttribute(nm, new THREE.BufferAttribute(arr, size));
  }
  const idx = new Uint32Array(idxTotal);
  let io = 0, vo = 0;
  list.forEach((g) => { for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo; io += g.index.count; vo += g.attributes.position.count; });
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

const vert = /* glsl */`
  attribute float ring;
  attribute float weight;
  uniform float uLen;
  uniform float uLens;
  uniform float uTan;
  uniform float uGoboRot;
  varying float vV;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  varying float vDist;
  varying vec3 vWorld;
  varying vec2 vGoboUv;
  varying float vWeight;
  void main() {
    float v = position.y;
    float r = (uLens + uTan * uLen * v) * ring;
    vec3 p = vec3(position.x * r, v * uLen, position.z * r);
    vec3 n = normalize(vec3(position.x, -uTan, position.z));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
    vPosV = mv.xyz;
    vNormalV = normalize(normalMatrix * n);
    vV = v;
    vDist = v * uLen;
    float c = cos(uGoboRot), s = sin(uGoboRot);
    vec2 q = vec2(position.x, position.z) * ring * 0.96;
    vGoboUv = 0.5 + 0.5 * vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    vWeight = weight;
    gl_Position = projectionMatrix * mv;
  }
`;

const frag = /* glsl */`
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uHaze;
  uniform float uEdge;
  uniform vec4 uPlane;     // oppervlak waar de bundel op valt (normaal xyz, afstand w)
  uniform float uHasPlane;
  uniform sampler2D uGobo;
  uniform float uHasGobo;
  varying float vV;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  varying float vDist;
  varying vec3 vWorld;
  varying vec2 vGoboUv;
  varying float vWeight;
  void main() {
    // Bundel loopt zacht uit op het oppervlak i.p.v. recht afgeknipt te worden
    float surf = 1.0;
    if (uHasPlane > 0.5) {
      float sd = dot(uPlane.xyz, vWorld) + uPlane.w;
      if (sd < 0.0) discard;
      surf = smoothstep(0.0, 0.6, sd);
    }
    float g = uHasGobo > 0.5 ? texture2D(uGobo, vGoboUv).r : 1.0;
    vec3 viewDir = normalize(-vPosV);
    float facing = abs(dot(normalize(vNormalV), viewDir));
    float edgePow = mix(1.2, 3.0, uEdge);
    float edge = pow(facing, edgePow);
    float fall = 1.0 / (1.0 + vDist * vDist * 0.012);
    float start = smoothstep(0.0, 0.015, vV);
    float end = uHasPlane > 0.5 ? 1.0 : 1.0 - smoothstep(0.85, 1.0, vV);
    float a = uIntensity * uHaze * edge * fall * start * end * surf * vWeight * g * 0.42;
    float n = fract(sin(dot(vPosV.xy * 3.1 + vDist, vec2(12.9898, 78.233))) * 43758.5453);
    a *= 0.94 + 0.06 * n;
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;

const whiteTex = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();

export function createBeam() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLen: { value: 10 }, uLens: { value: 0.08 }, uTan: { value: 0.2 },
      uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 1 }, uHaze: { value: 0.5 }, uEdge: { value: 0.3 },
      uPlane: { value: new THREE.Vector4(0, 1, 0, 0) }, uHasPlane: { value: 0 },
      uGobo: { value: whiteTex }, uHasGobo: { value: 0 }, uGoboRot: { value: 0 },
    },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo(), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.userData.isBeam = true;
  return mesh;
}

// ---------- lichtvlek (pool) met geprojecteerde gobo ----------
const poolVert = /* glsl */`
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const poolFrag = /* glsl */`
  uniform vec3 uEmit;
  uniform vec3 uDir;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uTan;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uEdge;
  uniform sampler2D uGobo;
  uniform float uHasGobo;
  uniform float uGoboRot;
  varying vec3 vWorld;
  void main() {
    vec3 d = vWorld - uEmit;
    float z = dot(d, uDir);
    if (z <= 0.01) discard;
    vec2 q = vec2(dot(d, uRight), dot(d, uUp)) / (z * uTan);
    float r = length(q);
    if (r > 1.0) discard;
    float w = mix(0.04, 0.65, uEdge);
    float soft = 1.0 - smoothstep(1.0 - w, 1.0, r);
    float c = cos(uGoboRot), s = sin(uGoboRot);
    vec2 uv = 0.5 + 0.5 * vec2(c * q.x - s * q.y, s * q.x + c * q.y) * 0.96;
    float g = uHasGobo > 0.5 ? texture2D(uGobo, uv).r : 1.0;
    float fall = 1.0 / (1.0 + z * z * 0.015);
    float a = uIntensity * soft * g * fall;
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;

export function createPool() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uEmit: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, -1, 0) }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 0, 1) },
      uTan: { value: 0.2 }, uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 1 }, uEdge: { value: 0.3 },
      uGobo: { value: whiteTex }, uHasGobo: { value: 0 }, uGoboRot: { value: 0 },
    },
    vertexShader: poolVert, fragmentShader: poolFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  m.frustumCulled = false;
  m.renderOrder = 9;
  m.raycast = () => {};
  m.userData.isBeam = true;
  return m;
}

// Zachte gloed-sprite voor de lens
let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.15, 'rgba(255,255,255,0.7)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
