// Volumetrische lichtbundel: een open kegel met een zachte, additieve shader.
import * as THREE from 'three';

let sharedGeo = null;
function geo() {
  if (sharedGeo) return sharedGeo;
  // Cilinder met as langs +Y van 0..1; de shader vormt hem om tot kegel.
  const g = new THREE.CylinderGeometry(1, 1, 1, 48, 24, true);
  g.translate(0, 0.5, 0);
  sharedGeo = g;
  return g;
}

const vert = /* glsl */`
  uniform float uLen;
  uniform float uLens;
  uniform float uTan;
  varying float vV;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  varying float vDist;
  varying vec3 vWorld;
  void main() {
    float v = position.y;
    float r = uLens + uTan * uLen * v;
    vec3 p = vec3(position.x * r, v * uLen, position.z * r);
    vec3 n = normalize(vec3(position.x, -uTan, position.z));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
    vPosV = mv.xyz;
    vNormalV = normalize(normalMatrix * n);
    vV = v;
    vDist = v * uLen;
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
  varying float vV;
  varying vec3 vNormalV;
  varying vec3 vPosV;
  varying float vDist;
  varying vec3 vWorld;
  void main() {
    // Bundel loopt zacht uit op het oppervlak i.p.v. recht afgeknipt te worden
    float surf = 1.0;
    if (uHasPlane > 0.5) {
      float sd = dot(uPlane.xyz, vWorld) + uPlane.w;
      if (sd < 0.0) discard;
      surf = smoothstep(0.0, 0.6, sd);
    }
    vec3 viewDir = normalize(-vPosV);
    float facing = abs(dot(normalize(vNormalV), viewDir));
    // Scherpe randen voor spots, zachte voor washes
    float edgePow = mix(1.2, 3.0, uEdge);
    float edge = pow(facing, edgePow);
    // Afname langs de bundel + zachte eindrand
    float fall = 1.0 / (1.0 + vDist * vDist * 0.012);
    float start = smoothstep(0.0, 0.015, vV);
    float end = uHasPlane > 0.5 ? 1.0 : 1.0 - smoothstep(0.85, 1.0, vV);
    float a = uIntensity * uHaze * edge * fall * start * end * surf * 0.42;
    // lichte ruis voor 'haze'-structuur
    float n = fract(sin(dot(vPosV.xy * 3.1 + vDist, vec2(12.9898, 78.233))) * 43758.5453);
    a *= 0.94 + 0.06 * n;
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;

export function createBeam() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLen: { value: 10 }, uLens: { value: 0.08 }, uTan: { value: 0.2 },
      uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 1 }, uHaze: { value: 0.5 }, uEdge: { value: 0.3 }, uPlane: { value: new THREE.Vector4(0, 1, 0, 0) }, uHasPlane: { value: 0 },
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
