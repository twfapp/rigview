// RigView – Camera: aanzichten (3D/boven/voor/zij) en inzoomen.
// Deze methodes worden aan de Viewport-klasse toegevoegd (zie viewport.js).
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { state, on, emit, getObj, getType, select, commit, patchConflicts } from '../core/store.js';
import { fixtureOutput } from '../core/dmx.js';
import { isMoving } from '../core/library.js';
import { builders, buildFixture } from './builders.js';
import { createBeam, glowTexture } from './beam.js';
import { DEG, QUALITY } from './constants.js';

export const cameraMethods = {
  // ---------- camera ----------
  setView(mode) {
    this.mode = mode;
    const target = this.orbit.target.clone();
    if (mode === 'persp') {
      this.camera = this.persp;
      this.orbit.object = this.persp;
      this.orbit.enableRotate = true;
      this.orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    } else {
      this.camera = this.ortho;
      this.orbit.object = this.ortho;
      this.orbit.enableRotate = false;
      this.orbit.mouseButtons.LEFT = THREE.MOUSE.PAN;
      const d = 80;
      if (mode === 'top') { this.ortho.position.set(target.x, d, target.z + 0.0001); this.ortho.up.set(0, 0, -1); }
      if (mode === 'front') { this.ortho.position.set(target.x, target.y, target.z + d); this.ortho.up.set(0, 1, 0); }
      if (mode === 'side') { this.ortho.position.set(target.x + d, target.y, target.z); this.ortho.up.set(0, 1, 0); }
      this.ortho.lookAt(target);
      this.orthoSize = this.orthoSize || 10;
      this.ortho.zoom = 1;
      this._updateOrtho();
    }
    this.renderPass.camera = this.camera;
    this.outline.renderCamera = this.camera;
    this.transform.camera = this.camera;
    this.orbit.update();
    emit('view', mode);
  },

  frameObjects(ids) {
    const box = new THREE.Box3();
    let any = false;
    const list = ids && ids.length ? ids : [...this.views.keys()].filter((id) => this.views.get(id)?.obj.type !== 'floor');
    for (const id of list) {
      const v = this.views.get(id);
      if (!v) continue;
      const b = new THREE.Box3().setFromObject(v.root);
      if (!b.isEmpty()) { box.union(b); any = true; }
    }
    if (!any) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = Math.max(3, size * 0.95);
    this.orbit.target.copy(c);
    if (this.camera === this.persp) {
      const dir = ids && ids.length ? this.persp.position.clone().sub(c).normalize() : new THREE.Vector3(0.38, 0.32, 1).normalize();
      this.persp.position.copy(c).addScaledVector(dir, dist);
    } else {
      this.orthoSize = Math.max(2, size * 0.6);
      this.ortho.zoom = 1;
      this.setView(this.mode);
    }
    this.orbit.update();
  }
  ,

  _updateOrtho() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    const half = this.orthoSize || 10;
    this.ortho.left = -half * (w / h); this.ortho.right = half * (w / h);
    this.ortho.top = half; this.ortho.bottom = -half;
    this.ortho.updateProjectionMatrix();
  },
};
