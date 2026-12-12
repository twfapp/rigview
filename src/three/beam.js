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

// Prisma: tot 8 beelden, middelpunten in eenheden van de straal van één beeld
export const MAX_FACETS = 8;

const vert = /* glsl */`
  uniform float uLen;
  uniform float uLens;
  uniform float uTan;
  uniform float uEnv;
  varying vec3 vWorld;
  varying vec3 vOrigin;
  varying vec3 vAxis;
  varying float vScale;
  void main() {
    float v = position.y;
    float r = (uLens + uTan * uLen * v) * 1.02 * uEnv;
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

// Gedeeld stuk: één beeld (rond, met gobo 1 en 2) op doorsnedecoördinaat q (1 = rand)
const imageFn = /* glsl */`
  uniform sampler2D uGobo;
  uniform float uHasGobo;
  uniform float uGoboRot;
  uniform sampler2D uGobo2;
  uniform float uHasGobo2;
  uniform float uEdge;
  uniform float uIris;
  uniform float uBlur;
  uniform vec4 uBladeA;
  uniform vec4 uBladeB;
  uniform float uBladeRot;
  uniform float uFrames;
  uniform sampler2D uAnimTex;
  uniform float uAnim;
  uniform float uAnimPhase;
  uniform float uAnimAng;
  uniform vec2 uFacets[${MAX_FACETS}];
  uniform int uNFacets;
  uniform float uFacetW;
  float gLod = 0.0; // extra vervaging voor verre/kleine bundels (tegen trapjes en moiré)
  float goboAt(sampler2D tex, vec2 q, float rot) {
    float c = cos(rot), sn = sin(rot);
    vec2 r = vec2(c * q.x - sn * q.y, sn * q.x + c * q.y);
    return textureLod(tex, 0.5 + 0.5 * r * 0.96, 0.6 + gLod + uBlur * 5.0).r;
  }
  float image(vec2 q) {
    float rr = length(q);
    float lim = uIris;
    if (rr > lim) return 0.0;
    float w = mix(0.025, 0.6, uEdge) + uBlur * 0.7;
    float a = 1.0 - smoothstep(lim * (1.0 - w), lim, rr);
    if (uFrames > 0.5) {
      // 4 framing-blades: blade k komt van boven (gedraaid met k×90° + unit-rotatie) en snijdt het
      // beeld af langs een rechte rand van A (links) naar B (rechts)
      float bw = 0.012 + uBlur * 0.25;
      for (int k = 0; k < 4; k++) {
        float ia = uBladeA[k], ib = uBladeB[k];
        if (ia + ib < 0.005) continue;
        float ang = float(k) * 1.5707963 + uBladeRot;
        float c = cos(ang), sn = sin(ang);
        vec2 p = vec2(c * q.x + sn * q.y, -sn * q.x + c * q.y);
        float edge = mix(1.0 - 2.0 * ia, 1.0 - 2.0 * ib, clamp((p.x + 1.0) * 0.5, 0.0, 1.0));
        a *= 1.0 - smoothstep(edge - bw, edge + bw, p.y);
      }
    }
    if (uHasGobo > 0.5) a *= goboAt(uGobo, q, uGoboRot);
    if (uHasGobo2 > 0.5) a *= goboAt(uGobo2, q, 0.0);
    if (uAnim > 0.5) {
      // animatiewiel: een schijf met een breakup-patroon die door de bundel schuift
      float c = cos(uAnimAng), sn = sin(uAnimAng);
      vec2 r = vec2(c * q.x - sn * q.y, sn * q.x + c * q.y);
      a *= 0.1 + 0.9 * textureLod(uAnimTex, r * 0.42 + vec2(uAnimPhase, 0.0), 0.4 + uBlur * 4.0).r;
    }
    return a;
  }
  float pattern(vec2 q) {
    if (uNFacets <= 1) return image(q);
    float s = 0.0;
    for (int k = 0; k < ${MAX_FACETS}; k++) {
      if (k >= uNFacets) break;
      s += image(q - uFacets[k]);
    }
    return s * uFacetW;
  }
`;

const frag = /* glsl */`
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uHaze;
  uniform float uLen;
  uniform float uLens;
  uniform float uTan;
  uniform float uEnv;
  uniform float uSteps;    // stappen door de bundel (kwaliteit)
  uniform float uMarch;    // 1 = gobo/prisma: echt door de bundel heen samplen
  uniform vec4 uPlane;     // oppervlak waar de bundel op valt (normaal xyz, afstand w)
  uniform float uHasPlane;
  varying vec3 vWorld;
  varying vec3 vOrigin;
  varying vec3 vAxis;
  varying float vScale;
  ${imageFn}

  // ruis zonder patroon (geen schuine streepjes zoals bij een regelmatige ruis)
  float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

  void main() {
    vec3 rd = normalize(vWorld - cameraPosition);
    vec3 w0 = cameraPosition - vOrigin;
    float lenW = uLen * vScale;
    float L1 = uLens * vScale;            // straal van één beeld bij de lens (wereld)
    float L = L1 * uEnv, T = uTan * uEnv; // omhullende kegel (met prisma breder)
    // Camera binnen de bundel? Dan de binnenkant tekenen, anders alleen de buitenkant
    float tCam = clamp(dot(w0, vAxis), 0.0, lenW);
    bool camInside = length(w0 - vAxis * tCam) < L + T * tCam;
    if (gl_FrontFacing == camInside) discard;
    if (uHasPlane > 0.5 && dot(uPlane.xyz, vWorld) + uPlane.w < -0.02) discard;

    vec3 ref = abs(vAxis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 ux = normalize(cross(vAxis, ref));
    vec3 uy = cross(vAxis, ux);
    float b = dot(rd, vAxis), d = dot(rd, w0), e = dot(vAxis, w0);

    if (uMarch < 0.5) {
      // ---- open bundel: analytisch (snel, rond en zacht) ----
      float den = max(1.0 - b * b, 1e-4);
      float sRay = (b * e - d) / den;
      float tAx = clamp((e - b * d) / den, 0.0, lenW);
      vec3 pRay = cameraPosition + rd * max(sRay, 0.0);
      vec3 off = pRay - (vOrigin + vAxis * tAx);
      float R = L1 + uTan * tAx;
      float ratio = clamp(length(off) / max(R, 1e-4), 0.0, 1.0);
      float chord = sqrt(max(0.0, 1.0 - ratio * ratio));
      float eE = min(1.0, uEdge + uBlur);
      float prof = pow(chord, mix(0.45, 1.6, eE)) * (1.0 - smoothstep(mix(0.9, 0.4, uBlur), 1.0, ratio));
      float surf = 1.0;
      if (uHasPlane > 0.5) {
        float sdF = dot(uPlane.xyz, vWorld) + uPlane.w;
        float sdP = dot(uPlane.xyz, pRay) + uPlane.w;
        surf = smoothstep(0.0, 0.9, 0.5 * (max(sdP, 0.0) + max(sdF, 0.0)));
      }
      float v = tAx / max(lenW, 1e-4);
      float fall = 1.0 / (1.0 + tAx * tAx * 0.012);
      float start = smoothstep(0.0, 0.02, v);
      float end = uHasPlane > 0.5 ? 1.0 : 1.0 - smoothstep(0.85, 1.0, v);
      float thick = clamp(R * 1.1, 0.35, 1.1);
      float a = uIntensity * uHaze * prof * fall * start * end * surf * 0.34 * thick;
      gl_FragColor = vec4(uColor * a, 1.0);
      return;
    }

    // ---- gobo / prisma: stukje kijkstraal binnen de kegel bepalen en erdoorheen samplen ----
    // kegel: |w|^2 - t^2 - (L + T t)^2 < 0, met w = w0 + s rd, t = e + b s
    float k = L + T * e;
    float A2 = 1.0 - b * b - T * T * b * b;
    float A1 = 2.0 * (d - e * b - k * T * b);
    float A0 = dot(w0, w0) - e * e - k * k;
    float sIn = camInside ? 0.0 : length(vWorld - cameraPosition);
    float s0 = sIn, s1 = sIn + 200.0;
    float disc = A1 * A1 - 4.0 * A2 * A0;
    if (disc > 0.0 && abs(A2) > 1e-6) {
      float sq = sqrt(disc);
      float r1 = (-A1 - sq) / (2.0 * A2), r2 = (-A1 + sq) / (2.0 * A2);
      float lo = min(r1, r2), hi = max(r1, r2);
      if (A2 > 0.0) { s0 = max(s0, lo); s1 = min(s1, hi); }
      else if (sIn + 0.01 < lo) { s1 = min(s1, lo); }
    }
    // binnen 0..lengte langs de as
    if (abs(b) > 1e-5) {
      float sa = (0.0 - e) / b, sb = (lenW - e) / b;
      s0 = max(s0, min(sa, sb)); s1 = min(s1, max(sa, sb));
    }
    // vóór het oppervlak
    if (uHasPlane > 0.5) {
      float pn = dot(uPlane.xyz, rd), p0 = dot(uPlane.xyz, cameraPosition) + uPlane.w;
      if (abs(pn) > 1e-5) { float sp = -p0 / pn; if (pn < 0.0) s1 = min(s1, sp); else s0 = max(s0, sp); }
    }
    s0 = max(s0, 0.0);
    if (s1 <= s0 + 1e-4) discard;
    // aantal stappen naar hoe vaak de kijkstraal het patroon kruist (lang pad door een smalle bundel = meer)
    float tMid = clamp(dot(w0 + rd * (0.5 * (s0 + s1)), vAxis), 0.0, lenW);
    float Rm = L1 + uTan * tMid;
    float N = clamp(uSteps * (0.6 + 0.35 * (s1 - s0) / max(Rm, 0.05)), uSteps * 0.6, 72.0);
    float ds = (s1 - s0) / N;
    float j = hash(gl_FragCoord.xy);
    // verre bundels iets zachter samplen (scheelt flikkerende lijntjes)
    gLod = 1.0 + clamp(log2(max(1.0, (s0 + s1) * 0.5 / 7.0)), 0.0, 2.5); // +1: textuur is 1024 (was 512)
    float acc = 0.0;
    for (int i = 0; i < 72; i++) {
      if (float(i) >= N) break;
      float s = s0 + (float(i) + j) * ds;
      vec3 w = w0 + rd * s;
      float t = dot(w, vAxis);
      vec3 off = w - vAxis * t;
      float R1 = L1 + uTan * t;
      vec2 q = vec2(dot(off, ux), dot(off, uy)) / max(R1, 1e-4);
      float dens = pattern(q);
      if (dens <= 0.0) continue;
      float fall = 1.0 / (1.0 + t * t * 0.012);
      float start = smoothstep(0.0, 0.02 * lenW, t);
      float end = uHasPlane > 0.5 ? 1.0 : 1.0 - smoothstep(0.85 * lenW, lenW, t);
      float surf = 1.0;
      if (uHasPlane > 0.5) surf = smoothstep(0.0, 0.25, dot(uPlane.xyz, cameraPosition + rd * s) + uPlane.w);
      acc += dens * fall * start * end * surf;
    }
    float pathLen = s1 - s0;
    // zelfde helderheid als de open bundel: gemiddelde dichtheid × (begrensde) dikte
    float a = uIntensity * uHaze * (acc / N) * 0.42 * clamp(pathLen * 0.55, 0.25, 1.1);
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;

// Animatiewiel-textuur: naadloos herhalende, golvende breakup (zoals een vlam/water-schijf)
let animTex = null;
export function animTexture() {
  if (animTex) return animTex;
  const N = 256, d = new Uint8Array(N * N * 4);
  const T = (k, x) => Math.sin((2 * Math.PI * k * x) / N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const w = x + 14 * T(2, y) + 7 * T(5, y + 0.3 * x) + 4 * T(9, y);
    let v = 0.5 + 0.5 * Math.sin((2 * Math.PI * 7 * w) / N + 1.7 * T(3, y));
    v = Math.min(1, Math.max(0, (v - 0.35) / 0.3));
    const i = (y * N + x) * 4; const b = Math.round(v * 255);
    d[i] = d[i + 1] = d[i + 2] = b; d[i + 3] = 255;
  }
  animTex = new THREE.DataTexture(d, N, N);
  animTex.wrapS = animTex.wrapT = THREE.RepeatWrapping;
  animTex.magFilter = THREE.LinearFilter; animTex.minFilter = THREE.LinearMipmapLinearFilter; animTex.generateMipmaps = true;
  animTex.needsUpdate = true;
  return animTex;
}

const whiteTex = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();

function facetUniforms() {
  return {
    uGobo: { value: whiteTex }, uHasGobo: { value: 0 }, uGoboRot: { value: 0 },
    uGobo2: { value: whiteTex }, uHasGobo2: { value: 0 }, uIris: { value: 1 }, uBlur: { value: 0 }, uBladeA: { value: new THREE.Vector4() }, uBladeB: { value: new THREE.Vector4() }, uBladeRot: { value: 0 }, uFrames: { value: 0 }, uAnimTex: { value: animTexture() }, uAnim: { value: 0 }, uAnimPhase: { value: 0 }, uAnimAng: { value: 0.35 },
    uFacets: { value: Array.from({ length: MAX_FACETS }, () => new THREE.Vector2()) }, uNFacets: { value: 0 }, uFacetW: { value: 1 },
  };
}

// Middelpunten van de prismabeelden (in eenheden van één beeld). Geeft de omhullende factor terug.
export function setFacets(u, n, linear, angle) {
  u.uNFacets.value = n > 1 ? Math.min(MAX_FACETS, n) : 0;
  if (n <= 1) { u.uFacetW.value = 1; return 1; }
  n = Math.min(MAX_FACETS, n);
  let maxR = 0;
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let k = 0; k < n; k++) {
    let x, y;
    if (linear) { x = (k - (n - 1) / 2) * 0.95; y = 0; }
    else { const r = n <= 3 ? 0.78 : n <= 5 ? 0.95 : 1.15; const a = (k / n) * Math.PI * 2; x = Math.cos(a) * r; y = Math.sin(a) * r; }
    u.uFacets.value[k].set(c * x - s * y, s * x + c * y);
    maxR = Math.max(maxR, Math.hypot(x, y));
  }
  // licht wordt over de beelden verdeeld, maar in de haze blijft een prisma fel
  u.uFacetW.value = Math.min(1, 1.7 / n);
  return 1 + maxR;
}

export function createBeam() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLen: { value: 10 }, uLens: { value: 0.08 }, uTan: { value: 0.2 }, uEnv: { value: 1 }, uMarch: { value: 0 }, uSteps: { value: 40 },
      uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 1 }, uHaze: { value: 0.5 }, uEdge: { value: 0.3 },
      uPlane: { value: new THREE.Vector4(0, 1, 0, 0) }, uHasPlane: { value: 0 },
      ...facetUniforms(),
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
  uniform float uLensR;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform mat4 uClipInv;   // wereld → lokaal van het geraakte object
  uniform vec3 uClipMin;
  uniform vec3 uClipMax;
  uniform float uHasClip;
  varying vec3 vWorld;
  ${imageFn}
  void main() {
    // alleen licht waar het geraakte oppervlak echt is (niet in de lucht naast de rand van het toneel)
    float edgeA = 1.0;
    if (uHasClip > 0.5) {
      vec3 lp = (uClipInv * vec4(vWorld, 1.0)).xyz;
      // afstand buiten de doos; zacht afsnijden over ±1 pixel (geen trapjes langs de toneelrand)
      vec3 o3 = max(uClipMin - lp, lp - uClipMax);
      float od = max(max(o3.x, o3.y), o3.z) - 0.01;
      float fw = max(fwidth(od), 1e-4);
      edgeA = 1.0 - smoothstep(-fw, fw, od);
      if (edgeA <= 0.0) discard;
    }
    vec3 d = vWorld - uEmit;
    float z = dot(d, uDir);
    if (z <= 0.01) discard;
    vec2 q = vec2(dot(d, uRight), dot(d, uUp)) / (uLensR + z * uTan);
    // scherpte meeschalen met de grootte op het scherm (juiste mipmap): geen trapjes/gaatjes in kleine gobo's
    vec2 fq = fwidth(q) * 0.5 * 1024.0;
    gLod = clamp(log2(max(max(fq.x, fq.y), 1.0)) - 0.6, 0.0, 6.0);
    float g = pattern(q);
    if (g <= 0.0) discard;
    float fall = 1.0 / (1.0 + z * z * 0.015);
    gl_FragColor = vec4(uColor * (uIntensity * g * fall * edgeA), 1.0);
  }
`;

export function createPool() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uEmit: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, -1, 0) }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 0, 1) },
      uTan: { value: 0.2 }, uLensR: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 1 }, uEdge: { value: 0.3 },
      uClipInv: { value: new THREE.Matrix4() }, uClipMin: { value: new THREE.Vector3() }, uClipMax: { value: new THREE.Vector3() }, uHasClip: { value: 0 },
      ...facetUniforms(),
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
