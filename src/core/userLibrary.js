// "Mijn bibliotheek": fixturetypes die je één keer importeert (GDTF) of bewaart,
// en die daarna in élk ontwerp beschikbaar zijn. Wordt op deze Mac bewaard.
const KEY = 'rigview:library';

// In de Mac-app staat de bibliotheek in een bestand (geen limiet); in de browser in localStorage.
let cache = null;
export function loadLibrary() {
  if (cache) return cache;
  try {
    const fromFile = window.rigview?.libLoad?.();
    if (fromFile) cache = JSON.parse(fromFile);
    else {
      cache = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (window.rigview?.libSave && cache.length) window.rigview.libSave(JSON.stringify(cache)); // eenmalig overzetten
    }
  } catch (e) { cache = []; }
  return cache;
}

export function saveLibrary(list) {
  cache = list;
  const text = JSON.stringify(list);
  if (window.rigview?.libSave) { window.rigview.libSave(text); try { localStorage.removeItem(KEY); } catch (e) {} return; }
  try { localStorage.setItem(KEY, text); } catch (e) { /* vol of geblokkeerd */ }
}

export function addToLibrary(types) {
  const list = loadLibrary();
  for (const t of types) {
    const i = list.findIndex((x) => x.id === t.id);
    if (i >= 0) list[i] = t; else list.push(t);
  }
  saveLibrary(list);
  return list;
}

export function removeFromLibrary(id) {
  saveLibrary(loadLibrary().filter((t) => t.id !== id));
}
