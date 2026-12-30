// RigView – Licht: fixtures per frame bijwerken (DMX → bundel, lens, lichtpool).
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { state, on, emit, getObj, getType, select, commit, patchConflicts } from '../core/store.js';
import { fixtureOutput, homeOf } from '../core/dmx.js';
import { moveHead } from '../core/motion.js';
import { isMoving, aimsTiltOnly } from '../core/library.js';
import { builders, buildFixture } from './builders.js';
import { createBeam, glowTexture, setFacets } from './beam.js';
import { DEG, QUALITY } from './constants.js';
import { goboTexture } from './gobos.js';

// lichtstroom van één lichtbron: bij een balk met cellen (pixbar) gedeeld door het aantal cellen
const lumensOf = (v) => (v.type.lumens || 5000) / (v.type.shape === 'pixbar' ? Math.max(1, v.type.cells || 8) : 1);

export const fixtureRenderMethods = {
  _buildLightPool() {
    const q = (QUALITY[state.doc?.settings?.quality] || QUALITY.medium);
    const shadowsOn = state.doc?.settings?.shadows !== false;
    this.lightPool.forEach((l) => { this.lightRoot.remove(l); this.lightRoot.remove(l.target); l.dispose?.(); });
    this.lightPool = [];
    for (let i = 0; i < q.lights; i++) {
      const l = new THREE.SpotLight(0xffffff, 0, 0, 0.3, 0.3, 2);
      l.castShadow = shadowsOn && i < q.shadows;
      if (l.castShadow) {
        l.shadow.mapSize.set(q.shadowSize, q.shadowSize);
        l.shadow.bias = -0.0004;
        l.shadow.normalBias = 0.02;
        l.shadow.camera.near = 0.2;
        l.shadow.camera.far = 60;
      }
      l.visible = true;
      l.layers.set(1); // alleen de hoofdweergave rekent de lichtval (extra vakken blijven licht)
      this.lightRoot.add(l);
      this.lightRoot.add(l.target);
      this.lightPool.push(l);
    }
  },

  // ---------- render ----------
  _updateFixtures(t) {
    const build = state.doc.settings.viewMode === 'build';
    const haze = build ? 0 : state.doc.settings.haze;
    const tmpDir = this._tmpV;
    const candidates = [];
    // Eerst alle posities bijwerken; anders raken de bundels bij het opstarten oppervlakken op een
    // verkeerde plek (oude matrices) en lijken ze 'afgeknipt'.
    this.world.updateMatrixWorld();
    if (this._solidsVersion !== this._lastSolidsVersion) {
      this._lastSolidsVersion = this._solidsVersion;
      for (const v of this.views.values()) v.dirtyBeam = true;
    }
    for (const v of this.views.values()) {
      if (v.obj.type !== 'fixture') continue;
      const o = v.obj;
      const wasDirty = v.dirtyBeam;
      const fo = fixtureOutput(o, t, v.headIndex);
      if (v.moving) { const m = moveHead(o, fo.pan, fo.tilt, this._frameDt || 0.016, homeOf(o)); fo.pan = m.pan.p; fo.tilt = m.tilt.p; }
      this._updateHead(v, o, fo, build, haze, tmpDir, candidates);
      for (const sv of v.subs || []) {
        if (wasDirty) sv.dirtyBeam = true;
        this._updateHead(sv, o, fixtureOutput(o, t, sv.headIndex), build, haze, tmpDir, candidates);
      }
    }

    // lichtpool toewijzen
    candidates.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.lightPool.length; i++) {
      const l = this.lightPool[i];
      const c = candidates[i];
      // let op: lampen nooit onzichtbaar maken (dan moet three.js alle shaders opnieuw bouwen)
      if (!c) { l.intensity = 0; continue; }
      l.position.copy(c.pos);
      l.target.position.copy(c.pos).addScaledVector(c.dir, 5);
      l.target.updateMatrixWorld();
      l.color.copy(c.v.out.color);
      l.angle = Math.min(1.45, c.half * 1.08);
      l.penumbra = Math.min(0.95, 0.12 + (c.v.type.edge ?? 0.3) * 0.8);
      const lumens = lumensOf(c.v);
      const solid = 2 * Math.PI * (1 - Math.cos(Math.max(0.02, c.half)));
      const cd = (lumens / solid) * 0.0016; // de lichtvlek (pool) doet de rest
      l.intensity = Math.min(6000, cd) * c.v.out.intensity * c.dim;
    }
  },

  // één lichtbron bijwerken: een gewone fixture, of één kop van een fixture met meerdere koppen
  _updateHead(v, o, out, build, haze, tmpDir, candidates) {
    // richting
    let pan = out.pan, tilt = out.tilt;
    // cellen van één balk (pixbar) delen beugel en kop: alleen cel 1 zet de richting
    const cellBar = v.headIndex != null && v.type.shape === 'pixbar';
    if (cellBar && v.headIndex > 0) { /* richting al gezet door cel 1 */ }
    else if (v.headIndex != null && !cellBar) {
      // losse koppen (Compar Kit JR): elke spot zijn eigen richting t.o.v. de balk (geen richtpunt)
      const ha = (o.headAim || [])[v.headIndex] || {};
      pan = ha.pan || 0; tilt = ha.tilt || 0;
    } else if (!v.moving) {
      if (o.focus) {
        const a = this.aimAngles(o.id, o.focus, { tiltOnly: aimsTiltOnly(v.type) });
        if (a) { pan = a.pan; tilt = a.tilt; }
      } else { pan = o.aimPan ?? 0; tilt = o.aimTilt ?? 0; }
    }
    if (cellBar && v.headIndex > 0) { /* gedeelde kop */ }
    else if (v.gdtfAxes) { v.yoke.rotation.z = -pan * DEG; v.head.rotation.x = tilt * DEG; }
    else { v.yoke.rotation.y = pan * DEG; v.head.rotation.x = tilt * DEG; }

    const I = o.hidden ? 0 : out.intensity;
    v.out.intensity = I;
    v.out.color.setRGB(out.color[0], out.color[1], out.color[2]);
    v.out.beam = out.beam;

    // lens
    v.lensMat.color.copy(v.out.color).multiplyScalar(build ? 0.12 + I * 0.9 : 0.04 + I * 1.6); // niet te fel: anders maakt de bloom er een blokje van
    v.glow.material.color.copy(v.out.color).multiplyScalar(I * 1.1);
    v.glow.visible = !build && I > 0.01;

    // bundel
    v.emitter.updateWorldMatrix(true, false);
    const pos = v.emitter.getWorldPosition(this._tmpV2);
    tmpDir.set(0, 1, 0).transformDirection(v.emitter.matrixWorld);
    if (v.dirtyBeam || tmpDir.distanceToSquared(v.lastDir) > 1e-6 || !v.lastPos || pos.distanceToSquared(v.lastPos) > 1e-6) {
      this.raycaster.set(pos, tmpDir);
      this.raycaster.near = 0.05; this.raycaster.far = 60;
      const hit = this.raycaster.intersectObjects(this.solids, false)[0];
      // Kegel ruim voorbij het raakpunt laten lopen; de shader knipt hem zacht af op het vlak.
      // (Bij een schuin vlak raakt de ene kant van de kegel eerder dan de andere.)
      const u0 = v.beam.material.uniforms;
      if (hit && hit.face) {
        const nrm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (nrm.dot(tmpDir) > 0) nrm.negate();
        v.hitPoint = (v.hitPoint || new THREE.Vector3()).copy(hit.point);
        v.hitNormal = (v.hitNormal || new THREE.Vector3()).copy(nrm);
        v.hitDist = hit.distance;
        v.hitObj = hit.object;
        u0.uPlane.value.set(nrm.x, nrm.y, nrm.z, -nrm.dot(hit.point));
        u0.uHasPlane.value = 1;
        v.beamLen = Math.min(80, hit.distance * 2.5 + 2);
      } else {
        u0.uHasPlane.value = 0;
        v.beamLen = 40;
        v.hitPoint = null;
        v.hitObj = null;
      }
      v.lastDir.copy(tmpDir);
      v.lastPos = (v.lastPos || new THREE.Vector3()).copy(pos);
      v.dirtyBeam = false;
    }
    const u = v.beam.material.uniforms;
    const half = Math.min(80, out.beam) / 2 * DEG;
    u.uLen.value = v.beamLen;
    u.uTan.value = Math.tan(half);
    u.uLens.value = v.lensR * 0.9 * (v.modelScale || 1);
    u.uColor.value.copy(v.out.color);
    const narrowBoost = Math.min(3, Math.sqrt(20 / Math.max(2, out.beam)));
    u.uIntensity.value = I * narrowBoost * Math.min(2, lumensOf(v) / 8000 + 0.4);
    u.uHaze.value = haze;
    u.uEdge.value = v.type.edge ?? 0.3;
    v.beam.visible = I > 0.003 && haze > 0.001;

    // gobo's (textuur laden zodra nodig) + rotatie
    // nieuwe gobo nog aan het laden? Dan de vorige laten staan (anders flitst kort de open bundel)
    const gEntry = out.gobo ? goboTexture(out.gobo) : null;
    let gTex = gEntry && gEntry.ready ? gEntry.tex : null;
    if (out.gobo && !gTex) gTex = v.lastGTex || null;
    v.lastGTex = out.gobo ? gTex : null;
    const g2Entry = out.gobo2 ? goboTexture(out.gobo2) : null;
    let g2Tex = g2Entry && g2Entry.ready ? g2Entry.tex : null;
    if (out.gobo2 && !g2Tex) g2Tex = v.lastG2Tex || null;
    v.lastG2Tex = out.gobo2 ? g2Tex : null;
    // gobo-rotatie: vaste stand (index) of draaien met de snelheid van de tafel
    if (out.goboIndex != null) v.goboAngle = out.goboIndex;
    else v.goboAngle += (out.goboSpin || 0) * (this._frameDt || 0.016);
    // prisma: meerdere beelden van dezelfde gobo, draaiend of op een vaste stand
    // prisma: vaste stand (index) of draaien; 'stop' houdt de huidige stand vast
    if (out.prismIndex != null) v.prismAngle = out.prismIndex;
    else v.prismAngle = (v.prismAngle || 0) + (out.prismSpin || 0) * (this._frameDt || 0.016);
    const facets = out.prism ? out.prismFacets : 0;
    const pAngle = v.prismAngle;
    const env = setFacets(u, facets, out.prismLinear, pAngle);
    u.uEnv.value = env;
    u.uHasGobo.value = gTex ? 1 : 0;
    if (gTex) u.uGobo.value = gTex;
    u.uHasGobo2.value = g2Tex ? 1 : 0;
    if (g2Tex) u.uGobo2.value = g2Tex;
    // gobo shake: snel heen en weer om de huidige stand (±14°), 3–9 keer per seconde
    if (out.goboShake) { v.shakeT = (v.shakeT || 0) + (this._frameDt || 0.016) * (3 + 6 * out.goboShake) * Math.PI * 2; v.goboShakeOff = Math.sin(v.shakeT) * 0.24; }
    else v.goboShakeOff = 0;
    u.uGoboRot.value = v.goboAngle + v.goboShakeOff;
    // iris snijdt het beeld kleiner, frost (en eventueel focus) maakt het zacht
    let blur = out.frost || 0;
    if (out.focus != null && v.hitDist) {
      const fd = 2 + out.focus * 28; // aanname: focus 0 = dichtbij (2 m), vol = ver (30 m)
      blur = Math.max(blur, Math.min(1, Math.abs(Math.log(v.hitDist / fd)) * 0.35));
    }
    u.uIris.value = out.iris ?? 1;
    u.uBlur.value = blur;
    v.animPhase = ((v.animPhase || 0) + (out.animSpeed || 0) * (this._frameDt || 0.016)) % 1000;
    u.uAnim.value = out.anim ? 1 : 0;
    u.uAnimPhase.value = v.animPhase;
    const bl = out.blades;
    u.uFrames.value = bl ? 1 : 0;
    if (bl) { u.uBladeA.value.set(...bl.a); u.uBladeB.value.set(...bl.b); u.uBladeRot.value = bl.rot; }
    // met gobo of prisma: alleen de scherpe gobo-stralen tekenen, geen volle bundel eromheen
    u.uMarch.value = gTex || g2Tex || facets > 1 || out.anim || out.blades || (out.iris ?? 1) < 0.97 ? 1 : 0;
    const ql = state.doc?.settings?.quality || 'medium';
    u.uSteps.value = (ql === 'low' ? 14 : ql === 'high' || ql === 'ultra' ? 32 : 22) * (facets > 1 ? 0.8 : 1);
    v.fx = { gTex, g2Tex, facets, linear: out.prismLinear, pAngle, iris: out.iris ?? 1, blur, anim: !!out.anim, animPhase: v.animPhase, blades: out.blades };

    // lichtvlek op het oppervlak
    this._updatePool(v, I, out, half, pos, tmpDir, gTex, build);

    if (build) { this._updateFocusLine(v, pos, tmpDir); return; }
    if (v.focusLine) v.focusLine.visible = false;
    // bij gobo/prisma doet de lichtvlek het patroon. Met een gobo de echte lamp helemaal uit:
    // anders staat er een ronde spot achter het gobobeeld (Floris: "geen spot achter de gobo")
    const gob = v.fx && (v.fx.gTex || v.fx.g2Tex);
    const dim = gob ? 0 : v.fx && v.fx.blades ? 0.03 : v.fx && (v.fx.facets > 1 || v.fx.anim) ? 0.12 : 1;
    if (I > 0.003 && dim > 0) candidates.push({ v, score: I * lumensOf(v), pos: pos.clone(), dir: tmpDir.clone(), half, dim });
  },

  _updatePool(v, I, out, half, pos, dir, gTex, build) {
    const pool = v.pool;
    if (!pool) return;
    if (build || I < 0.003 || !v.hitPoint || v.obj.hidden) { pool.visible = false; return; }
    const n = v.hitNormal;
    const d = v.hitDist || pos.distanceTo(v.hitPoint);
    // grootte van het vlak: de lichtvlek is bij een schuine inval een ellips die aan de verre kant
    // veel verder uitloopt dan aan de dichte kant → ruim nemen (buiten de vlek wordt niets getekend)
    const fxE = v.fx && v.fx.facets > 1 ? 2.2 : 1;
    const a = Math.min(1.4, Math.atan(Math.tan(half) * fxE) + 0.03);
    const th = Math.acos(Math.min(1, Math.abs(n.dot(dir))));
    const lensW = v.beam.material.uniforms.uLens.value * v.emitter.matrixWorld.getMaxScaleOnAxis() * fxE;
    const far = (d * Math.sin(a)) / Math.max(0.06, Math.cos(Math.min(1.5, th + a)));
    const near = (d * Math.sin(a)) / Math.max(0.06, Math.cos(Math.max(-1.5, th - a)));
    const size = Math.min(2 * (Math.max(far, near) + lensW) * 1.15 + 0.3, 90);
    pool.position.copy(v.hitPoint).addScaledVector(n, 0.004);
    pool.quaternion.setFromUnitVectors(this._zAxis || (this._zAxis = new THREE.Vector3(0, 0, 1)), n);
    pool.scale.set(size, size, 1);
    const u = pool.material.uniforms;
    u.uEmit.value.copy(pos);
    u.uDir.value.copy(dir);
    const e = v.emitter.matrixWorld.elements;
    u.uRight.value.set(e[0], e[1], e[2]).normalize();
    u.uUp.value.set(e[8], e[9], e[10]).normalize();
    u.uTan.value = Math.tan(half);
    u.uLensR.value = v.beam.material.uniforms.uLens.value * v.emitter.matrixWorld.getMaxScaleOnAxis();
    u.uColor.value.copy(v.out.color);
    // helderheid: lichtstroom verdeeld over de bundel, begrensd zodat het niet uitbrandt
    const lumens = lumensOf(v);
    const solid = 2 * Math.PI * (1 - Math.cos(Math.max(0.02, half)));
    const k = Math.min(1.1, Math.sqrt((lumens / 8000) * (0.2 / solid)) * 0.22);
    u.uIntensity.value = I * k;
    u.uEdge.value = v.type.edge ?? 0.3;
    const fx = v.fx || {};
    setFacets(u, fx.facets || 0, fx.linear, fx.pAngle || 0);
    u.uHasGobo.value = fx.gTex ? 1 : 0;
    if (fx.gTex) u.uGobo.value = fx.gTex;
    u.uHasGobo2.value = fx.g2Tex ? 1 : 0;
    if (fx.g2Tex) u.uGobo2.value = fx.g2Tex;
    u.uGoboRot.value = v.goboAngle + (v.goboShakeOff || 0);
    u.uIris.value = fx.iris ?? 1;
    u.uBlur.value = fx.blur || 0;
    u.uAnim.value = fx.anim ? 1 : 0;
    u.uAnimPhase.value = fx.animPhase || 0;
    u.uFrames.value = fx.blades ? 1 : 0;
    if (fx.blades) { u.uBladeA.value.set(...fx.blades.a); u.uBladeB.value.set(...fx.blades.b); u.uBladeRot.value = fx.blades.rot; }
    // lichtvlek afsnijden op de randen van het geraakte object
    const ho = v.hitObj;
    if (ho && ho.geometry) {
      if (!ho.geometry.boundingBox) ho.geometry.computeBoundingBox();
      u.uClipInv.value.copy(ho.matrixWorld).invert();
      u.uClipMin.value.copy(ho.geometry.boundingBox.min);
      u.uClipMax.value.copy(ho.geometry.boundingBox.max);
      u.uHasClip.value = 1;
    } else u.uHasClip.value = 0;
    pool.visible = true;
  },


};
