// RigView – Hulpvenster.
import { ctx } from './context.js';
import * as THREE from 'three';
import {
  state, on, emit, loadDoc, getObj, getType, select, selectedObjs, addObject, addObjects, updateObject, updateMany,
  removeObjects, duplicateObjects, commit, undo, redo, nextFid, catalogDefaults, findFreeAddress, footprint, fixtures,
  setSetting, autoPatch, children,
} from '../core/store.js';
import { isMoving } from '../core/library.js';
import { h, icon, modal, numInput, toast, contextMenu } from '../ui/dom.js';

export function showHelp() {
  modal({ title: 'RigView – snel op weg', body: h('div', { class: 'hint', style: { fontSize: '13px', lineHeight: 1.6 } },
    h('p', {}, h('b', {}, '1. Bouwen. '), 'Sleep een toneel, truss of trekstang uit de bibliotheek naar de 3D-weergave. Versleep met de pijlen (W) of draai (E). Maten pas je rechts aan.'),
    h('p', {}, h('b', {}, '2. Fixtures. '), 'Sleep fixtures op een truss: ze hangen er meteen aan en krijgen automatisch een nummer en adres. Of selecteer een truss en kies “Vul met fixtures”.'),
    h('p', {}, h('b', {}, '3. Richten. '), 'Conventionele lampen richt je met “Klik om te richten” (of toets A). Moving heads volgen de console of de Programmer.'),
    h('p', {}, h('b', {}, '4. Live. '), 'Stuur Art-Net vanaf de Hog naar je Mac. Patch dezelfde universe/adressen; de pil rechtsboven wordt groen.'),
    h('p', {}, h('b', {}, '5. Bewaren. '), '⌘S slaat op als .rigview-bestand. Je laatste sessie wordt ook automatisch bewaard.')),
    actions: [{ label: 'Sluiten', primary: true }] });
}
