// RigView – online fixturebronnen (draait in het hoofdproces, dus geen CORS-gedoe).
//  • Open Fixture Library: gratis, geen account. Bestanden komen van GitHub.
//  • GDTF Share: officiële fabrieksbestanden, met je (gratis) gdtf-share.com-account.
const { app, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

const OFL_API = 'https://api.github.com/repos/OpenLightingProject/open-fixture-library/git/trees/';
const OFL_RAW = 'https://raw.githubusercontent.com/OpenLightingProject/open-fixture-library/master/';
const GS = 'https://gdtf-share.com/apis/public/';

const cacheDir = () => { const d = path.join(app.getPath('userData'), 'fixture-cache'); fs.mkdirSync(d, { recursive: true }); return d; };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const UA = { 'User-Agent': 'RigView' };

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { ...UA, ...headers } });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json();
}

// ---------- Open Fixture Library ----------
async function oflIndex(force = false) {
  const f = path.join(cacheDir(), 'ofl-index.json');
  const c = readJson(f);
  if (c && !force && Date.now() - c.at < 7 * 24 * 3600e3) return c.data;
  // alleen de map 'fixtures' ophalen (2 kleine API-aanvragen i.p.v. de hele repository)
  const root = await getJson(OFL_API + 'master');
  const fx = (root.tree || []).find((t) => t.path === 'fixtures');
  if (!fx) throw new Error('fixturemap niet gevonden');
  const [tree, mans] = await Promise.all([getJson(`${OFL_API}${fx.sha}?recursive=1`), getJson(OFL_RAW + 'fixtures/manufacturers.json')]);
  const list = [];
  for (const t of tree.tree || []) {
    const m = /^([^/]+)\/([^/]+)\.json$/.exec(t.path);
    if (!m) continue;
    list.push({ path: `fixtures/${t.path}`, man: m[1], key: m[2], manufacturer: mans[m[1]]?.name || m[1] });
  }
  const data = { fixtures: list };
  fs.writeFileSync(f, JSON.stringify({ at: Date.now(), data }));
  return data;
}

async function oflFixture(p) {
  if (!/^fixtures\/[\w-]+\/[\w-]+\.json$/.test(p)) throw new Error('ongeldig pad');
  const f = path.join(cacheDir(), 'ofl-' + p.replace(/[/\\]/g, '_'));
  const c = readJson(f);
  if (c) return c;
  let [fx, mans] = await Promise.all([getJson(OFL_RAW + p), oflManufacturers()]);
  let man = p.split('/')[1];
  // sommige fixtures verwijzen door naar hetzelfde apparaat onder een ander merk
  if (fx.redirectTo && /^[\w-]+\/[\w-]+$/.test(fx.redirectTo)) { man = fx.redirectTo.split('/')[0]; fx = await getJson(`${OFL_RAW}fixtures/${fx.redirectTo}.json`); }
  const out = { fixture: fx, manufacturer: mans[man]?.name || man, key: p };
  fs.writeFileSync(f, JSON.stringify(out));
  return out;
}

let mansCache = null;
async function oflManufacturers() {
  if (mansCache) return mansCache;
  mansCache = await getJson(OFL_RAW + 'fixtures/manufacturers.json');
  return mansCache;
}

// ---------- GDTF Share ----------
let gsCookie = null;
const credFile = () => path.join(app.getPath('userData'), 'gdtf-share.bin');

function saveCreds(user, password) {
  const raw = JSON.stringify({ user, password });
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(raw) : Buffer.from(raw);
  fs.writeFileSync(credFile(), data);
}
function loadCreds() {
  try {
    const buf = fs.readFileSync(credFile());
    const raw = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString();
    return JSON.parse(raw);
  } catch (e) { return null; }
}

async function gsLogin(user, password, remember = true) {
  const creds = user ? { user, password } : loadCreds();
  if (!creds) throw new Error('nog niet ingelogd');
  const r = await fetch(GS + 'login.php', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ user: creds.user, password: creds.password }) });
  const setCookie = r.headers.get('set-cookie') || '';
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.result === false) throw new Error(body.error || 'inloggen mislukt (controleer gebruikersnaam/wachtwoord)');
  gsCookie = setCookie.split(',').map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
  if (user && remember) saveCreds(user, password);
  return { ok: true, user: creds.user };
}

async function gsList(force = false) {
  const f = path.join(cacheDir(), 'gdtf-share-list.json');
  const c = readJson(f);
  if (c && !force && Date.now() - c.at < 24 * 3600e3) return c.data;
  if (!gsCookie) await gsLogin();
  const body = await getJson(GS + 'getList.php', { Cookie: gsCookie });
  if (body.result === false) throw new Error(body.error || 'lijst ophalen mislukt');
  const data = (body.list || []).map((x) => ({
    rid: x.rid, manufacturer: x.manufacturer, fixture: x.fixture, revision: x.revision,
    modes: (x.modes || []).map((m) => `${m.name} (${m.dmxfootprint})`), rating: x.rating, date: x.lastModified || x.creationDate,
  }));
  fs.writeFileSync(f, JSON.stringify({ at: Date.now(), data }));
  return data;
}

async function gsDownload(rid) {
  if (!gsCookie) await gsLogin();
  const r = await fetch(`${GS}downloadFile.php?rid=${encodeURIComponent(rid)}`, { headers: { ...UA, Cookie: gsCookie } });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.slice(0, 2).toString() !== 'PK') throw new Error('geen geldig GDTF-bestand ontvangen (opnieuw inloggen?)');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function gsStatus() { const c = loadCreds(); return { saved: !!c, user: c?.user || '' }; }
function gsLogout() { gsCookie = null; try { fs.unlinkSync(credFile()); } catch (e) {} return true; }

module.exports = { oflIndex, oflFixture, gsLogin, gsList, gsDownload, gsStatus, gsLogout };
