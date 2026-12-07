// RigView – Slepen vanuit de bibliotheek naar de 3D-weergave.
import { ctx } from './context.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../core/store.js';
import { isMoving } from '../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../ui/dom.js';
import { addItem } from './actions/place.js';
import { importGdtfFiles } from './actions/importGdtf.js';

export function initDragDrop() {
  const center = ctx.center;
center.addEventListener('dragover', (e) => {
  if (![...e.dataTransfer.types].includes('application/x-rigview')) return;
  e.preventDefault();
  center.classList.add('drop-hover');
});
center.addEventListener('dragleave', () => center.classList.remove('drop-hover'));
center.addEventListener('drop', (e) => {
  center.classList.remove('drop-hover');
  const raw = e.dataTransfer.getData('application/x-rigview');
  if (!raw) return;
  e.preventDefault();
  const item = JSON.parse(raw);
  const pl = ctx.viewport.placementAt(e.clientX, e.clientY);
  if (item.kind !== 'fixture' && pl) pl.rigId = null;
  addItem(item, pl);
});

  // .gdtf-bestanden uit Finder op het venster slepen
  window.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault(); // nooit naar het bestand navigeren
    const files = [...e.dataTransfer.files].filter((f) => /\.gdtf$/i.test(f.name));
    if (!files.length) return toast('Alleen .gdtf-bestanden kun je hier neerzetten');
    await importGdtfFiles(await Promise.all(files.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() }))));
  });
}
