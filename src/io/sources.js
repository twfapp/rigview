// RigView – toegang tot online fixturebronnen vanuit het venster.
// In de Mac-app via het hoofdproces; in de browser (testen) alleen Open Fixture Library rechtstreeks.
const api = () => window.rigview?.sources;
const OFL_API = 'https://api.github.com/repos/OpenLightingProject/open-fixture-library/git/trees/';
const OFL_RAW = 'https://raw.githubusercontent.com/OpenLightingProject/open-fixture-library/master/';

const unwrap = (r) => { if (!r.ok) throw new Error(r.error); return r.data; };

export const hasGdtfShare = () => !!api();

// De volledige Open Fixture Library zit in de app (src/data/ofl-catalog.json): werkt altijd, ook offline.
let catalog = null;
export async function loadCatalog() {
  if (catalog) return catalog;
  // als apart bestand meegebouwd; pas geladen als je gaat zoeken (werkt ook via file:// in de Mac-app)
  catalog = (await import('../data/ofl-catalog.json')).default;
  catalog.byPath = new Map(catalog.fixtures.map((f) => [f.path, f]));
  return catalog;
}
export const catalogNow = () => catalog;

export async function oflIndex(force) {
  if (!force) {
    try { const c = await loadCatalog(); return { fixtures: c.fixtures, builtIn: true }; } catch (e) { /* online proberen */ }
  }
  if (api()) return unwrap(await api().oflIndex(force));
  const root = await fetch(OFL_API + 'master').then((r) => r.json());
  const fx = (root.tree || []).find((t) => t.path === 'fixtures');
  if (!fx) throw new Error(root.message || 'fixturemap niet gevonden');
  const [tree, mans] = await Promise.all([fetch(`${OFL_API}${fx.sha}?recursive=1`).then((r) => r.json()), fetch(OFL_RAW + 'fixtures/manufacturers.json').then((r) => r.json())]);
  return { fixtures: (tree.tree || []).map((t) => /^([^/]+)\/([^/]+)\.json$/.exec(t.path)).filter(Boolean).map((m) => ({ path: `fixtures/${m[0]}`, man: m[1], key: m[2], manufacturer: mans[m[1]]?.name || m[1] })) };
}

export async function oflFixture(path) {
  try { const c = await loadCatalog(); const f = c.byPath.get(path); if (f) return { fixture: f.data, manufacturer: f.realManufacturer || f.manufacturer, key: path }; } catch (e) { /* online */ }
  if (api()) return unwrap(await api().oflFixture(path));
  let fx = await fetch(OFL_RAW + path).then((r) => r.json());
  let man = path.split('/')[1];
  if (fx.redirectTo) { man = fx.redirectTo.split('/')[0]; fx = await fetch(`${OFL_RAW}fixtures/${fx.redirectTo}.json`).then((r) => r.json()); }
  const mans = await fetch(OFL_RAW + 'fixtures/manufacturers.json').then((r) => r.json());
  return { fixture: fx, manufacturer: mans[man]?.name || man, key: path };
}

export async function gsStatus() { return api() ? unwrap(await api().gsStatus()) : { saved: false, user: '' }; }
export async function gsLogin(user, pw, remember) { return unwrap(await api().gsLogin(user, pw, remember)); }
export async function gsLogout() { return unwrap(await api().gsLogout()); }
export async function gsList(force) { return unwrap(await api().gsList(force)); }
export async function gsDownload(rid) { return unwrap(await api().gsDownload(rid)); }
