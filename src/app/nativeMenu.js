// RigView – de menu's (Bestand, Bewerken, Toevoegen, Patch, …) in de echte Mac-menubalk bovenin het scherm.
// Bron is dezelfde lijst als ⌘K (commands.js). De renderer stuurt de menu's naar Electron; een klik komt
// terug als 'run:<id>'. Grijs/vinkjes blijven bij doordat we opnieuw sturen zodra er iets verandert.
import { on } from '../core/store.js';
import { MENUS, commands } from './commands.js';

let runs = new Map();
let lastJson = '';

// '⇧⌘O' → 'Shift+CmdOrCtrl+O'; enkele toetsen (Q, 1, Tab) alleen tonen, niet vastleggen
function accel(key) {
  if (!key) return null;
  let k = String(key), mods = [];
  if (k.includes('⇧')) { mods.push('Shift'); k = k.replace('⇧', ''); }
  if (k.includes('⌥')) { mods.push('Alt'); k = k.replace('⌥', ''); }
  if (k.includes('⌘') || k.startsWith('Ctrl+')) { mods.push('CmdOrCtrl'); k = k.replace('⌘', '').replace('Ctrl+', ''); }
  const name = { '⌫': 'Backspace', Esc: 'Escape', Tab: 'Tab' }[k] || k.toUpperCase();
  return { accelerator: [...mods, name].join('+'), register: mods.includes('CmdOrCtrl') };
}

function build() {
  runs = new Map();
  const used = new Set(['CmdOrCtrl+,']); // ⌘, zit al in het RigView-menu
  const all = commands();
  return MENUS.map((menu) => {
    const items = [];
    all.filter((c) => c.menu === menu).forEach((c, i) => {
      if (c.sep && items.length) items.push({ type: 'separator' });
      const id = `${menu}:${i}`;
      if (c.items) {
        items.push({ label: c.label, submenu: c.items.map((s, j) => { const sid = `${id}:${j}`; runs.set(sid, s.onClick); return { id: sid, label: s.label, type: 'checkbox', checked: !!s.checked }; }) });
        return;
      }
      runs.set(id, c.run);
      const it = { id, label: c.label };
      const a = accel(c.key);
      if (a) {
        it.accelerator = a.accelerator;
        if (!a.register || used.has(a.accelerator)) it.registerAccelerator = false; // toets zelf doet de renderer
        used.add(a.accelerator);
      }
      if (c.nat) it.nat = c.nat; // in een tekstveld: gewoon tekst knippen/plakken
      else if (c.when) it.enabled = !!c.when();
      if (c.checked) { it.type = 'checkbox'; it.checked = !!c.checked(); }
      items.push(it);
    });
    return { label: menu, items };
  });
}

export function syncNativeMenu() {
  const api = window.rigview;
  if (!api?.setMenu) return;
  let tpl;
  try { tpl = build(); } catch (e) { return; }
  const json = JSON.stringify(tpl);
  if (json === lastJson) return;
  lastJson = json;
  api.setMenu(tpl);
}

export function runNativeMenu(id) {
  const typing = (() => { const a = document.activeElement; return a && ((a.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(a.type)) || a.tagName === 'TEXTAREA' || a.isContentEditable); })();
  const nat = findNat(id);
  if (typing && nat) { document.execCommand(nat); return; }
  const fn = runs.get(id);
  if (fn) Promise.resolve().then(() => fn()).finally(() => setTimeout(syncNativeMenu, 50));
}

function findNat(id) {
  try { const tpl = JSON.parse(lastJson); for (const m of tpl) for (const it of m.items) if (it.id === id) return it.nat || null; } catch (e) { /* niets */ }
  return null;
}

export function initNativeMenu() {
  if (!window.rigview?.setMenu) return false;
  let t = null;
  const soon = () => { clearTimeout(t); t = setTimeout(syncNativeMenu, 120); };
  for (const ev of ['selection', 'doc', 'settings', 'dirty', 'changed', 'object', 'file', 'prefs', 'panels']) on(ev, soon);
  window.addEventListener('focus', soon);
  setInterval(syncNativeMenu, 1500); // vangnet voor vinkjes die niet via een event lopen (vensters, aanzichten)
  syncNativeMenu();
  return true;
}
