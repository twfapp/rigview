// Bestanden openen/opslaan – via Electron, met browser-terugval (handig om te testen).
import { state, loadDoc, setDirty, emit, fixtures, getType, getObj, embedUsedTypes } from '../core/store.js';
import { toast } from '../ui/dom.js';

const api = window.rigview;
export const isElectron = !!api?.isElectron;

// Laatste sessie bewaren: in de Mac-app als bestand, anders in localStorage
export function writeAutosave(text = serialize()) {
  if (window.rigview?.autoSave) { window.rigview.autoSave(text); return; }
  try { localStorage.setItem('rigview:autosave', text); } catch (e) {}
}
export function readAutosave() {
  try { const t = window.rigview?.autoLoad?.(); if (t) return t; } catch (e) {}
  try { return localStorage.getItem('rigview:autosave'); } catch (e) { return null; }
}

export function serialize() {
  embedUsedTypes();
  const d = state.doc;
  return JSON.stringify({ ...d, app: 'RigView', version: 1, savedAt: new Date().toISOString() }, null, 1);
}

function baseName(p) { return (p || '').split(/[\\/]/).pop().replace(/\.rigview$|\.json$/i, ''); }

export async function saveDoc({ saveAs = false } = {}) {
  const text = serialize();
  if (isElectron) {
    const r = await api.saveFile({ path: state.filePath, text, saveAs, defaultName: `${state.doc.name || 'Ontwerp'}.rigview` });
    if (!r) return false;
    state.filePath = r.path;
    state.doc.name = baseName(r.path);
  } else {
    download(`${state.doc.name || 'Ontwerp'}.rigview`, text, 'application/json');
  }
  setDirty(false);
  emit('file', state.filePath);
  toast('Opgeslagen');
  writeAutosave(text);
  return true;
}

export async function openDoc() {
  if (isElectron) {
    const r = await api.openFile();
    if (!r) return false;
    return loadText(r.text, r.path);
  }
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.rigview,.json';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return res(false); res(loadText(await f.text(), null, f.name)); };
    inp.click();
  });
}

export function loadText(text, path, name) {
  try {
    const d = JSON.parse(text);
    if (!Array.isArray(d.objects)) throw new Error('geen RigView-bestand');
    loadDoc(d, path);
    if (path || name) state.doc.name = baseName(path || name);
    emit('file', path);
    toast(`Geopend: ${state.doc.name}`);
    return true;
  } catch (e) {
    toast(`Kan bestand niet openen: ${e.message}`, 4000);
    return false;
  }
}

export function download(name, data, mime = 'text/plain') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function exportText(name, text, filters) {
  if (isElectron) return api.exportFile({ defaultName: name, data: text, filters });
  download(name, text);
  return true;
}

export async function exportPng(name, dataUrl) {
  if (isElectron) return api.exportFile({ defaultName: name, data: dataUrl.split(',')[1], encoding: 'base64', filters: [{ name: 'PNG', extensions: ['png'] }] });
  const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click();
  return true;
}

export function patchCsv() {
  const rows = [['Fixture', 'Naam', 'Type', 'Fabrikant', 'Kanalen', 'Universe', 'Adres', 'Eindadres', 'Hangt aan', 'X (m)', 'Y (m)', 'Z (m)']];
  const list = fixtures().slice().sort((a, b) => (a.fid || 0) - (b.fid || 0));
  for (const f of list) {
    const t = getType(f.typeId);
    const parent = f.parent ? getObj(f.parent) : null;
    const wp = window.__rv?.viewport?.worldPosition(f.id);
    rows.push([f.fid ?? '', f.name || '', t.name, t.manufacturer || '', t.channels.length, f.universe ?? '', f.address ?? '',
      f.address ? f.address + t.channels.length - 1 : '', parent?.name || '',
      wp ? wp.x.toFixed(2) : '', wp ? wp.y.toFixed(2) : '', wp ? wp.z.toFixed(2) : '']);
  }
  return rows.map((r) => r.map((c) => (/[;",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(';')).join('\n');
}
