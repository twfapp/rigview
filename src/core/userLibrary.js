// "Mijn bibliotheek": fixturetypes die je één keer importeert (GDTF) of bewaart,
// en die daarna in élk ontwerp beschikbaar zijn. Wordt op deze Mac bewaard.
const KEY = 'rigview:library';

export function loadLibrary() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
}

export function saveLibrary(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* vol of geblokkeerd */ }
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
