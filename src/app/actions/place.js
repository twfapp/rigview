// RigView – Toevoegen vanuit de bibliotheek (fixtures automatisch genummerd, gepatcht en gericht).
import { autoRealModel } from './realModels.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../../core/store.js';
import { isMoving } from '../../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../../ui/dom.js';
import { PROPS } from '../../core/props.js';
import { ctx } from '../context.js';

export function freeSlotOnRig(rigId) {
  const rig = getObj(rigId);
  const L = rig.length || 6;
  const xs = children(rigId).map((c) => c.position[0]).sort((a, b) => a - b);
  if (!xs.length) return 0;
  for (let x = -L / 2 + 0.4; x <= L / 2 - 0.4; x += 0.5) if (xs.every((v) => Math.abs(v - x) > 0.45)) return +x.toFixed(2);
  return 0;
}

export function lastUniverse() {
  const us = fixtures().map((f) => f.universe).filter(Boolean);
  return us.length ? Math.max(...us) : 1;
}

export function autoAddress(typeId) {
  const n = getType(typeId).channels.length;
  let u = lastUniverse();
  let a = findFreeAddress(u, n, 1);
  while (a == null && u < 64) { u++; a = findFreeAddress(u, n, 1); }
  return { universe: u, address: a };
}

export function defaultFocus(worldPos, hang = true) {
  if (!hang) return [+worldPos.x.toFixed(2), +(worldPos.y + 3).toFixed(2), +(worldPos.z - 3).toFixed(2)];
  return [+worldPos.x.toFixed(2), 1.0, +(worldPos.z > -2 ? worldPos.z - 4 : worldPos.z).toFixed(2)];
}

// Bibliotheek-item → typeId (catalogus/GDTF Share eerst in Mijn bibliotheek zetten)
export async function resolveFixtureItem(item) {
  if (item.kind === 'catalog' || item.kind === 'gdtfshare') {
    const r = await addItem(item, { resolveOnly: true });
    return r;
  }
  return item.kind === 'fixture' ? item.typeId : null;
}

export async function addItem(item, placement) {
  // fixture uit de ingebouwde bibliotheek: eerst in Mijn bibliotheek zetten, dan plaatsen (eerste mode)
  if (item.kind === 'catalog') {
    const { importCatalog } = await import('./importCatalog.js');
    const types = await importCatalog(item.id, { quiet: true });
    item = { kind: 'fixture', typeId: (item.mode && types.find((t) => t.catalog?.mode === item.mode)) ? types.find((t) => t.catalog.mode === item.mode).id : types[0].id };
    autoRealModel(item.typeId);
  }
  // fixture uit GDTF Share: downloaden (paar seconden), in Mijn bibliotheek zetten, dan plaatsen
  if (item.kind === 'gdtfshare') {
    const { importGdtfShare } = await import('./importGdtfShare.js');
    try {
      const types = await importGdtfShare(item);
      const pick = item.mode && types.find((t) => String(t.name).endsWith(`· ${item.mode}`));
      item = { kind: 'fixture', typeId: (pick || types[0]).id };
    } catch (e) { toast(`Downloaden mislukt: ${e.message}`, 5000); return null; }
  }
  if (placement?.resolveOnly) return item.kind === 'fixture' ? item.typeId : null;
  if (item.kind === 'fixture') {
    const type = getType(item.typeId);
    let parent = null, position = [0, 0, 0], hang = false;
    if (placement?.rigId) { parent = placement.rigId; position = placement.local.toArray().map((v) => +v.toFixed(3)); hang = true; }
    else if (placement?.point) { position = placement.point.toArray().map((v) => +v.toFixed(3)); }
    else {
      const selRig = selectedObjs().find((o) => o.type === 'truss' || o.type === 'pipe') || (selectedObjs()[0]?.parent && getObj(selectedObjs()[0].parent));
      if (selRig && (selRig.type === 'truss' || selRig.type === 'pipe')) {
        parent = selRig.id; hang = true;
        const v = ctx.viewport.views.get(selRig.id);
        position = [freeSlotOnRig(selRig.id), v?.root.userData.hangY ?? -0.15, 0];
      }
    }
    if (!parent && !placement) {
      // los toegevoegd zonder plek: naast elkaar op de vloer vóór het toneel zetten, niet op één hoop
      const loose = state.doc.objects.filter((x) => x.type === 'fixture' && !x.parent && Math.abs(x.position[2] - 3) < 0.01).length;
      position = [+((loose % 12) * 0.7 - 3.85).toFixed(2), 0, +(3 + Math.floor(loose / 12) * 0.8).toFixed(2)];
    }
    const o = addObject({ type: 'fixture', typeId: type.id, name: '', fid: nextFid(), parent, position, hang, ...autoAddress(type.id) }, { record: false });
    if (!isMoving(type)) {
      const wp = ctx.viewport.worldPosition(o.id);
      if (wp) o.focus = defaultFocus(wp, hang);
    }
    emit('object', { id: o.id, patch: { focus: o.focus } });
    commit(`${type.name} toegevoegd`);
    return o;
  }
  const d = catalogDefaults(item.type, item.style);
  let position = [0, 0, 0];
  if (placement?.point) position = placement.point.toArray().map((v) => +v.toFixed(3));
  if (item.type === 'truss' || item.type === 'pipe') position[1] = Math.max(position[1], 6);
  const names = { truss: 'Truss', pipe: 'Trekstang', stage: 'Toneel', box: 'Blok', wall: 'Wand', screen: 'LED-scherm', person: 'Persoon', floor: 'Vloer', seating: 'Tribune' };
  if (item.type === 'prop') names.prop = PROPS[d.style]?.name;
  const count = state.doc.objects.filter((o) => o.type === item.type && (item.type !== 'prop' || o.style === d.style)).length + 1;
  return addObject({ type: item.type, name: `${names[item.type] || item.type} ${count}`, position, ...d });
}
