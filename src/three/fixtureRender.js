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
      v.yoke.rotation.y = pan * DEG;
      v.head.rotation.x = tilt * DEG;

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
        v.beamLen = hit ? hit.distance : 40;
        v.lastDir.copy(tmpDir);
        v.lastPos = (v.lastPos || new THREE.Vector3()).copy(pos);
        v.dirtyBeam = false;
      }
      const u = v.beam.material.uniforms;
      const half = Math.min(80, out.beam) / 2 * DEG;
      u.uLen.value = v.beamLen;
      u.uTan.value = Math.tan(half);
      u.uLens.value = v.lensR * 0.9;
      u.uColor.value.copy(v.out.color);
      const narrowBoost = Math.min(3, Math.sqrt(20 / Math.max(2, out.beam)));
      u.uIntensity.value = I * narrowBoost * Math.min(2, (v.type.lumens || 5000) / 8000 + 0.4);
      u.uHaze.value = haze;
      u.uEdge.value = v.type.edge ?? 0.3;
      v.beam.visible = I > 0.003 && haze > 0.001;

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
      const cd = (lumens / solid) * 0.0024;
      l.intensity = Math.min(6000, cd) * c.v.out.intensity;
    }
  },
};
