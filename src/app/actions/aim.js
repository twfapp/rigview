// RigView – Richten op een klikpunt (conventioneel: richtpunt, moving heads: pan/tilt).
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../../core/store.js';
import { isMoving } from '../../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../../ui/dom.js';
import { ctx } from '../context.js';

export function aimSelected() {
  const fx = selectedObjs().filter((o) => o.type === 'fixture');
  if (!fx.length) return toast('Selecteer eerst één of meer fixtures');
  const banner = h('div', { class: 'aim-banner' }, `Klik op het toneel om ${fx.length > 1 ? `${fx.length} fixtures` : 'de fixture'} te richten · Esc = annuleren`);
  ctx.center.append(banner);
  const off = on('aim', (v) => { if (!v) { banner.remove(); off(); } });
  ctx.viewport.startAim((p) => {
    const pt = p.toArray().map((x) => +x.toFixed(3));
    fx.forEach((f) => {
      const t = getType(f.typeId);
      if (isMoving(t)) {
        const a = ctx.viewport.aimAngles(f.id, pt);
        f.preview = { ...(f.preview || {}), pan: +(((a.pan + 540) % 360) - 180).toFixed(1), tilt: +a.tilt.toFixed(1), intensity: f.preview?.intensity ?? 1 };
        // tilt buiten bereik? draai pan 180 en tilt negatief
        if (Math.abs(f.preview.tilt) > (t.tilt || 270) / 2) { f.preview.tilt = -f.preview.tilt; f.preview.pan = f.preview.pan > 0 ? f.preview.pan - 180 : f.preview.pan + 180; }
        emit('object', { id: f.id, patch: { preview: f.preview } });
      } else {
        f.focus = pt;
        emit('object', { id: f.id, patch: { focus: pt } });
      }
    });
    commit('Gericht');
  });
}
