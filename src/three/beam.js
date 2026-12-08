// Volumetrische lichtbundel: één kegel waarvan de shader per pixel de dikte van de bundel langs de
// kijkstraal uitrekent (rond en zacht, geen lagen). Een gobo snijdt het patroon in alle lagen, zodat je in de haze echte
// 'breakups' ziet. Daarnaast een lichtvlek (pool) op het oppervlak waar de bundel landt, met
// dezelfde gobo erin geprojecteerd — zonder dat daar een dure echte lamp voor nodig is.
import * as THREE from 'three';

let sharedGeo = null;
function geo() {
  if (sharedGeo) return sharedGeo;
  // Eén open kegelmantel (as langs +Y van 0..1); de shader rekent per pixel uit hoeveel 'licht in de
  // haze' de kijkstraal door de kegel heen ziet. Zo krijg je één ronde, zachte bundel zonder lagen of lijnen.
  const g = new THREE.CylinderGeometry(1, 1, 1, 72, 24, true);
  g.translate(0, 0.5, 0);
  sharedGeo = g;
  return sharedGeo;
}

const vert = /* glsl */`
  uniform float uLen;
  uniform float uLens;
  uniform float uTan;
  varying vec3 vWorld;
  varying vec3 vOrigin;
  varying vec3 vAxis;
  varying float vScale;
  void main() {
    float v = position.y;
    float r = (uLens + uTan * uLen * v) * 1.02;
    vec3 p = vec3(position.x * r, v * uLen, position.z * r);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorld = wp.xyz;
    vOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 ax = (modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vScale = length(ax);
    vAxis = ax / max(vScale, 1e-6);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const frag = /* glsl */`
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uHaze;
  uniform float uEdge;
  uniform float uLen;
  uniform float uLens;
  uniform float uTan;
  uniform vec4 uPlane;     // oppervlak waar de bundel op valt (normaal xyz, afstand w)
  uniform float uHasPlane;
  uniform sampler2D uGobo;
  uniform float uHasGobo;
  uniform float uGoboRot;
  varying vec3 vWorld;
  varying vec3 vOrigin;
  varying vec3 vAxis;
  varying float vScale;
  void main() {
    // Kijkstraal camera → dit punt; dichtstbijzijnde punt van die straal tot de bundelas
    vec3 rd = normalize(vWorld - cameraPosition);
    vec3 w0 = cameraPosition - vOrigin;
    float b = dot(rd, vAxis);
    float d = dot(rd, w0), e = dot(vAxis, w0);
    float den = max(1.0 - b * b, 1e-4);
    float sRay = (b * e - d) / den;            // positie langs de kijkstraal
    float tAx = (e - b * d) / den;             // positie langs de bundelas (wereld)
    float lenW = uLen * vScale;
    // Camera binnen de bundel? Dan de binnenkant tekenen, anders alleen de buitenkant
    // (de achterkant verdwijnt achter het oppervlak waar de bundel op valt → dat gaf een harde lijn).
    float tCam = clamp(dot(cameraPosition - vOrigin, vAxis), 0.0, lenW);
    float rCam = (uLens + uTan * tCam / vScale) * vScale;
    bool camInside = length((cameraPosition - vOrigin) - vAxis * tCam) < rCam;
    if (gl_FrontFacing == camInside) discard;
    tAx = clamp(tAx, 0.0, lenW);
    vec3 pRay = cameraPosition + rd * max(sRay, 0.0);
    vec3 pAx = vOrigin + vAxis * tAx;
    vec3 off = pRay - pAx;
    float dist = length(off);
    float R = (uLens + uTan * tAx / vScale) * vScale;
    float ratio = clamp(dist / max(R, 1e-4), 0.0, 1.0);
    // lengte van de koorde door de kegel → ronde, volle bundel; zachte rand tegen kartels
    float chord = sqrt(max(0.0, 1.0 - ratio * ratio));
    float prof = pow(chord, mix(0.45, 1.6, uEdge)) * (1.0 - smoothstep(0.9, 1.0, ratio));
    // gobo: patroon in de doorsnede van de bundel
    float g = 1.0;
    if (uHasGobo > 0.5) {
      vec3 ref = abs(vAxis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 ux = normalize(cross(vAxis, ref));
      vec3 uy = cross(vAxis, ux);
      vec2 q = vec2(dot(off, ux), dot(off, uy)) / max(R, 1e-4);
      float c = cos(uGoboRot), sn = sin(uGoboRot);
      q = vec2(c * q.x - sn * q.y, sn * q.x + c * q.y);
      g = texture2D(uGobo, 0.5 + 0.5 * q * 0.96).r;
    }
    // Zacht uitlopen op het oppervlak waar de bundel op valt (geen naad)
    float surf = 1.0;
    if (uHasPlane > 0.5) {
      float sdF = dot(uPlane.xyz, vWorld) + uPlane.w;
      if (sdF < -0.02) discard;
      float sdP = dot(uPlane.xyz, pRay) + uPlane.w;
      surf = smoothstep(0.0, 0.9, 0.5 * (max(sdP, 0.0) + max(sdF, 0.0)));
    }
    float v = tAx / max(lenW, 1e-4);
    float fall = 1.0 / (1.0 + tAx * tAx * 0.012);
    float start = smoothstep(0.0, 0.02, v);
    float end = uHasPlane > 0.5 ? 1.0 : 1.0 - smoothstep(0.85, 1.0, v);
    // dikkere bundel = meer haze in de kijkstraal, maar niet onbeperkt
    float thick = clamp(R * 1.1, 0.35, 1.1);
    float a = uIntensity * uHaze * prof * fall * start * end * surf * g * 0.34 * thick;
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
    side: THREE.DoubleSide, // de shader kiest: buitenkant, of binnenkant als je ín de bundel staat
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
  uniform mat4 uClipInv;   // wereld → lokaal van het geraakte object
  uniform vec3 uClipMin;
  uniform vec3 uClipMax;
  uniform float uHasClip;
  varying vec3 vWorld;
  void main() {
    // alleen licht waar het geraakte oppervlak echt is (niet in de lucht naast de rand van het toneel)
    if (uHasClip > 0.5) {
      vec3 lp = (uClipInv * vec4(vWorld, 1.0)).xyz;
      vec3 eps = vec3(0.01);
      if (any(lessThan(lp, uClipMin - eps)) || any(greaterThan(lp, uClipMax + eps))) discard;
    }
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
      uClipInv: { value: new THREE.Matrix4() }, uClipMin: { value: new THREE.Vector3() }, uClipMax: { value: new THREE.Vector3() }, uHasClip: { value: 0 },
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
