// RigView – Licht: fixtures per frame bijwerken (DMX → bundel, lens, lichtpool).
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { state, on, emit, getObj, getType, select, commit, patchConflicts } from '../core/store.js';
import { fixtureOutput } from '../core/dmx.js';
import { isMoving } from '../core/library.js';
import { builders, buildFixture } from './builders.js';
import { createBeam, glowTexture } from './beam.js';
import { DEG, QUALITY } from './constants.js';
import { goboTexture } from './gobos.js';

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
      const out = fixtureOutput(o, t);
      // richting
      let pan = out.pan, tilt = out.tilt;
      if (!v.moving) {
        if (o.focus) {
          const a = this.aimAngles(o.id, o.focus);
          if (a) { pan = a.pan; tilt = a.tilt; }
        } else { pan = o.aimPan ?? 0; tilt = o.aimTilt ?? 0; }
      }
      if (v.gdtfAxes) { v.yoke.rotation.z = -pan * DEG; v.head.rotation.x = tilt * DEG; }
      else { v.yoke.rotation.y = pan * DEG; v.head.rotation.x = tilt * DEG; }

      const I = o.hidden ? 0 : out.intensity;
      v.out.intensity = I;
      v.out.color.setRGB(out.color[0], out.color[1], out.color[2]);
      v.out.beam = out.beam;

      // lens
      v.lensMat.color.copy(v.out.color).multiplyScalar(build ? 0.12 + I * 0.9 : 0.04 + I * 6);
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
      u.uIntensity.value = I * narrowBoost * Math.min(2, (v.type.lumens || 5000) / 8000 + 0.4);
      u.uHaze.value = haze;
      u.uEdge.value = v.type.edge ?? 0.3;
      v.beam.visible = I > 0.003 && haze > 0.001;

      // gobo (textuur laden zodra nodig) + rotatie
      const gEntry = out.gobo ? goboTexture(out.gobo) : null;
      const gTex = gEntry && gEntry.ready ? gEntry.tex : null;
      v.goboAngle += (out.goboSpin || 0) * (this._frameDt || 0.016) * 2;
      u.uHasGobo.value = gTex ? 1 : 0;
      if (gTex) u.uGobo.value = gTex;
      u.uGoboRot.value = v.goboAngle;

      // prisma: drie bundels rond de as (de middenbundel verdwijnt, zoals bij een echt 3-facet prisma)
      this._updatePrism(v, out, u, I, haze, half);

      // lichtvlek op het oppervlak
      this._updatePool(v, I * (out.prism ? 0.35 : 1), out, half, pos, tmpDir, gTex, build);

      if (build) { this._updateFocusLine(v, pos, tmpDir); continue; }
      if (v.focusLine) v.focusLine.visible = false;
      if (I > 0.003) candidates.push({ v, score: I * (v.type.lumens || 5000), pos: pos.clone(), dir: tmpDir.clone(), half });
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
      const lumens = c.v.type.lumens || 5000;
      const solid = 2 * Math.PI * (1 - Math.cos(Math.max(0.02, c.half)));
      const cd = (lumens / solid) * 0.0016; // de lichtvlek (pool) doet de rest
      l.intensity = Math.min(6000, cd) * c.v.out.intensity;
    }
  },

  _updatePool(v, I, out, half, pos, dir, gTex, build) {
    const pool = v.pool;
    if (!pool) return;
    if (build || I < 0.003 || !v.hitPoint || v.obj.hidden) { pool.visible = false; return; }
    const n = v.hitNormal;
    const d = v.hitDist || pos.distanceTo(v.hitPoint);
    const R = d * Math.tan(half);
    const cosI = Math.max(0.15, Math.abs(n.dot(dir)));
    const size = Math.min(R * 2 / cosI + 0.2, 60);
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
    u.uColor.value.copy(v.out.color);
    // helderheid: lichtstroom verdeeld over de bundel, begrensd zodat het niet uitbrandt
    const lumens = v.type.lumens || 5000;
    const solid = 2 * Math.PI * (1 - Math.cos(Math.max(0.02, half)));
    const k = Math.min(1.1, Math.sqrt((lumens / 8000) * (0.2 / solid)) * 0.22);
    u.uIntensity.value = I * k;
    u.uEdge.value = v.type.edge ?? 0.3;
    u.uHasGobo.value = gTex ? 1 : 0;
    if (gTex) u.uGobo.value = gTex;
    u.uGoboRot.value = v.goboAngle;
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

  _updatePrism(v, out, u, I, haze, half) {
    const on = !!out.prism && I > 0.003 && haze > 0.001;
    if (!on) { if (v.prism) v.prism.visible = false; return; }
    if (!v.prism) {
      const g = new THREE.Group();
      g.scale.setScalar(1 / (v.modelScale || 1));
      v.prismBeams = [];
      for (let k = 0; k < 3; k++) {
        const pivot = new THREE.Group();
        pivot.rotation.y = (k * Math.PI * 2) / 3;
        const b = createBeam();
        b.userData.objId = v.obj.id;
        b.raycast = () => {};
        pivot.add(b);
        g.add(pivot);
        v.prismBeams.push(b);
      }
      v.emitter.add(g);
      v.prism = g;
      v.prismAngle = 0;
    }
    v.prism.visible = true;
    v.beam.visible = false;
    v.prismAngle += (out.prismSpin || 0.15) * (this._frameDt || 0.016);
    v.prism.rotation.y = v.prismAngle;
    const spread = Math.min(0.5, half * 1.15 + 0.035);
    for (const b of v.prismBeams) {
      b.rotation.x = spread;
      const bu = b.material.uniforms;
      for (const key of ['uLen', 'uLens', 'uTan', 'uHaze', 'uEdge', 'uHasGobo', 'uGoboRot', 'uHasPlane']) bu[key].value = u[key].value;
      bu.uGobo.value = u.uGobo.value;
      bu.uPlane.value.copy(u.uPlane.value);
      bu.uColor.value.copy(u.uColor.value);
      bu.uIntensity.value = u.uIntensity.value * 0.55;
    }
  },
};
