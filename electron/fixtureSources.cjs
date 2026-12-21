// RigView – online fixturebronnen (draait in het hoofdproces, dus geen CORS-gedoe).
//  • Open Fixture Library: gratis, geen account. Bestanden komen van GitHub.
//  • GDTF Share: officiële fabrieksbestanden, met je (gratis) gdtf-share.com-account.
const { app } = require('electron');
const crypto = require('crypto');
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
// Login bewaren ZONDER de macOS-sleutelhanger: die vroeg bij het opstarten om toestemming en liet RigView
// vastlopen tot je antwoordde (safeStorage is synchroon). Nu: AES-256-GCM met een eigen sleutel in de
// app-map (alleen leesbaar voor jou). Het oude gdtf-share.bin wordt niet meer gelezen: één keer opnieuw inloggen.
const credFile = () => path.join(app.getPath('userData'), 'gdtf-share-login.json');
const oldCredFile = () => path.join(app.getPath('userData'), 'gdtf-share.bin');
const keyFile = () => path.join(app.getPath('userData'), 'rigview-local.key');
let credCache = null;
function localKey() {
  try { const k = fs.readFileSync(keyFile()); if (k.length === 32) return k; } catch (e) { /* nog niet gemaakt */ }
  const k = crypto.randomBytes(32);
  fs.writeFileSync(keyFile(), k, { mode: 0o600 });
  return k;
}
function saveCreds(user, password) {
  credCache = { user, password };
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', localKey(), iv);
  const data = Buffer.concat([c.update(JSON.stringify({ user, password }), 'utf8'), c.final()]);
  fs.writeFileSync(credFile(), JSON.stringify({ v: 2, user, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }), { mode: 0o600 });
}
function loadCreds() {
  if (credCache) return credCache;
  try {
    const f = JSON.parse(fs.readFileSync(credFile(), 'utf8'));
    const d = crypto.createDecipheriv('aes-256-gcm', localKey(), Buffer.from(f.iv, 'base64'));
    d.setAuthTag(Buffer.from(f.tag, 'base64'));
    credCache = JSON.parse(Buffer.concat([d.update(Buffer.from(f.data, 'base64')), d.final()]).toString('utf8'));
    return credCache;
  } catch (e) { return null; }
}

async function gsLogin(user, password, remember = true) {
  const creds = user ? { user, password } : loadCreds();
  if (!creds) throw new Error('nog niet ingelogd');
  // formulier-post, net als de officiële voorbeeldclients
  const r = await fetch(GS + 'login.php', {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ user: creds.user, password: creds.password }).toString(),
  });
  const cookies = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : (r.headers.get('set-cookie') || '').split(/,(?=\s*\w+=)/);
  const text = await r.text();
  let body = {}; try { body = JSON.parse(text); } catch (e) { /* geen JSON */ }
  if (!r.ok || body.result === false || /invalid|wrong|fail/i.test(body.error || '')) throw new Error(body.error || 'inloggen mislukt (controleer gebruikersnaam/wachtwoord)');
  gsCookie = cookies.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
  if (!gsCookie) throw new Error('inloggen mislukt (geen sessie ontvangen)');
  if (user && remember) saveCreds(user, password);
  return { ok: true, user: creds.user };
}

async function gsList(force = false) {
  const f = path.join(cacheDir(), 'gdtf-share-list.json');
  const c = readJson(f);
  if (c && !force && Date.now() - c.at < 24 * 3600e3) return c.data;
  if (!gsCookie) await gsLogin();
  let body = await getJson(GS + 'getList.php', { Cookie: gsCookie });
  // sessie verlopen? één keer opnieuw inloggen
  if (!body.list || !body.list.length) { await gsLogin(); body = await getJson(GS + 'getList.php', { Cookie: gsCookie }); }
  if (!body.list || !body.list.length) throw new Error(body.error || 'lijst ophalen mislukt (opnieuw inloggen?)');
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
function gsLogout() { gsCookie = null; credCache = null; for (const f of [credFile(), oldCredFile()]) { try { fs.unlinkSync(f); } catch (e) { /* al weg */ } } return true; }

module.exports = { oflIndex, oflFixture, gsLogin, gsList, gsDownload, gsStatus, gsLogout };
