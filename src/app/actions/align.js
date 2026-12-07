// RigView – Verdelen en uitlijnen.
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../../core/store.js';
import { isMoving } from '../../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../../ui/dom.js';
import { ctx } from '../context.js';

export function distribute(axis) {
  const sel = selectedObjs();
  if (sel.length < 3) return toast('Selecteer minstens 3 objecten');
  const sorted = sel.slice().sort((a, b) => a.position[axis] - b.position[axis]);
  const a = sorted[0].position[axis], b = sorted[sorted.length - 1].position[axis];
  const map = new Map(sorted.map((o, i) => [o.id, a + ((b - a) * i) / (sorted.length - 1)]));
  updateMany(sorted.map((o) => o.id), (o) => { const p = [...o.position]; p[axis] = +map.get(o.id).toFixed(3); return { position: p }; }, { label: 'Verdeeld' });
}
export function alignAxis(axis) {
  const sel = selectedObjs();
  if (sel.length < 2) return;
  const v = sel[0].position[axis];
  updateMany(sel.map((o) => o.id), (o) => { const p = [...o.position]; p[axis] = v; return { position: p }; }, { label: 'Uitgelijnd' });
}
