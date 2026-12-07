// RigView – toegang tot online fixturebronnen vanuit het venster.
// In de Mac-app via het hoofdproces; in de browser (testen) alleen Open Fixture Library rechtstreeks.
const api = () => window.rigview?.sources;
const OFL_API = 'https://api.github.com/repos/OpenLightingProject/open-fixture-library/git/trees/';
const OFL_RAW = 'https://raw.githubusercontent.com/OpenLightingProject/open-fixture-library/master/';

const unwrap = (r) => { if (!r.ok) throw new Error(r.error); return r.data; };

export const hasGdtfShare = () => !!api();

export async function oflIndex(force) {
  if (api()) return unwrap(await api().oflIndex(force));
  const root = await fetch(OFL_API + 'master').then((r) => r.json());
  const fx = (root.tree || []).find((t) => t.path === 'fixtures');
  if (!fx) throw new Error(root.message || 'fixturemap niet gevonden');
  const [tree, mans] = await Promise.all([fetch(`${OFL_API}${fx.sha}?recursive=1`).then((r) => r.json()), fetch(OFL_RAW + 'fixtures/manufacturers.json').then((r) => r.json())]);
  return { fixtures: (tree.tree || []).map((t) => /^([^/]+)\/([^/]+)\.json$/.exec(t.path)).filter(Boolean).map((m) => ({ path: `fixtures/${m[0]}`, man: m[1], key: m[2], manufacturer: mans[m[1]]?.name || m[1] })) };
}

export async function oflFixture(path) {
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
