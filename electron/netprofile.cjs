'use strict';
// Netwerk per programma (25-12-2026): ShowCue en RigView zetten bij het openen zelf het adres van de netwerkkabel goed.
// ShowCue = HogNet (OSC), RigView = Fixture Net (Art-Net/sACN). Dit bestand is GELIJK in beide projecten:
//   showcue/netprofile.cjs  en  rigview/electron/netprofile.cjs
// Alleen de netwerkkabel wordt aangepast, wifi nooit. Gebruikt macOS `networksetup`.
// Gedeelde map ~/Library/Application Support/ShowCue-RigView:
//   profielen.json = instellingen per programma, eigenaar.json = welk programma het netwerk nu heeft (laatst geopend wint),
//   vooraf.json = hoe de kabel stond voor de eerste keer wisselen (om terug te zetten), bezig-<app>.json = "ik ben met de tafel verbonden".
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const DEFAULTS = {
  showcue: { on: true, mode: 'manual', ip: '172.31.0.2', mask: '255.255.0.0', service: '' },
  rigview: { on: true, mode: 'manual', ip: '10.0.0.2', mask: '255.0.0.0', service: '' },
};
const NAMES = { showcue: 'ShowCue', rigview: 'RigView' };
const FAKE = process.env.NETPROFILE_BIN || ''; // alleen voor tests: map met nep-networksetup en nep-ifconfig
const DIR = process.env.NETPROFILE_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'ShowCue-RigView');
const NS = FAKE ? path.join(FAKE, 'networksetup') : '/usr/sbin/networksetup';
const IFC = FAKE ? path.join(FAKE, 'ifconfig') : '/sbin/ifconfig';
const supported = process.platform === 'darwin' || !!FAKE;

const isIp = (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(String(s)) && String(s).split('.').every((n) => Number(n) <= 255);
const toBits = (ip) => String(ip).split('.').map((n) => Number(n).toString(2).padStart(8, '0')).join('');
const isMask = (s) => isIp(s) && /^1+0*$/.test(toBits(s));
const sameNet = (a, b, mask) => { if (!isIp(a) || !isIp(b) || !isMask(mask)) return false; const n = toBits(mask).lastIndexOf('1') + 1; return toBits(a).slice(0, n) === toBits(b).slice(0, n); };
const run = (bin, args, timeout = 8000) => new Promise((resolve) => {
  execFile(bin, args, { timeout, env: { ...process.env, LANG: 'C', LC_ALL: 'C' } }, (err, out, errOut) => resolve({ ok: !err, text: `${out || ''}${errOut || ''}` }));
});
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (_) { return null; } };
function writeJson(f, data) {
  fs.mkdirSync(DIR, { recursive: true });
  const p = path.join(DIR, f), tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2)); fs.renameSync(tmp, p);
}

// profiel controleren (van het scherm of uit het bestand); geeft een foutmelding of null
function checkProfile(p) {
  if (!p || (p.mode !== 'manual' && p.mode !== 'dhcp')) return 'Kies vast adres of automatisch';
  if (p.mode === 'manual') {
    if (!isIp(p.ip) || /^(0|127|22[4-9]|2[3-5]\d)\./.test(p.ip)) return 'Het IP-adres klopt niet';
    if (!isMask(p.mask)) return 'Het subnetmasker klopt niet';
  }
  return null;
}

// "(1) USB 10/100/1000 LAN" + "(Hardware Port: USB 10/100/1000 LAN, Device: en5)"
function parseServices(text) {
  const out = []; let name = null;
  for (const line of String(text).split('\n')) {
    const d = /^\(Hardware Port:\s*(.*?),\s*Device:\s*([^)]*)\)/.exec(line);
    if (d) { if (name && d[2]) out.push({ name, port: d[1], dev: d[2].trim() }); name = null; continue; }
    const a = /^\((\d+|\*)\)\s+(.+)$/.exec(line); if (a) name = a[1] === '*' ? null : a[2].trim(); // (*) = uitgezet
  }
  return out;
}
const isWired = (s) => /^en\d+$/.test(s.dev) && !/wi-?fi|airport|wlan|bridge|bluetooth|iphone|ipad|vpn/i.test(`${s.port} ${s.name}`);
function parseLinks(text) {
  const st = {}; let dev = '';
  for (const line of String(text).split('\n')) {
    const a = /^([a-z0-9]+):\s+flags=/.exec(line); if (a) dev = a[1];
    const b = /^\s+status:\s*(\w+)/.exec(line); if (b && dev) st[dev] = b[1] === 'active';
  }
  return st;
}
function parseInfo(text) {
  const get = (k) => { const m = new RegExp(`^${k}:\\s*(\\S+)`, 'm').exec(text); return m && isIp(m[1]) ? m[1] : ''; };
  return { mode: /^Manual Configuration/m.test(text) ? 'manual' : /^DHCP Configuration/m.test(text) ? 'dhcp' : 'anders', ip: get('IP address'), mask: get('Subnet mask'), router: get('Router') };
}
const matches = (cur, p) => p.mode === 'dhcp' ? cur.mode === 'dhcp' : cur.mode === 'manual' && cur.ip === p.ip && cur.mask === p.mask;
const describe = (p) => p.mode === 'dhcp' ? 'automatisch (DHCP)' : `${p.ip} / ${p.mask}`;

// app = 'showcue' | 'rigview'; onEvent(soort, tekst) = melding (soort: herstel | let | ok); onChange() = adres is net veranderd
function create({ app, onEvent = () => {}, onChange = () => {} }) {
  const other = app === 'showcue' ? 'rigview' : 'showcue';
  let state = { state: 'start', ok: null, text: 'Nog niet gecontroleerd' };
  let services = [], fails = 0, nextTry = 0, busyAt = 0, busyWas = null, okDev = '', lastFail = '', queue = Promise.resolve();
  const profile = () => { const p = { ...DEFAULTS[app], ...((readJson('profielen.json') || {})[app] || {}) }; return checkProfile(p) ? { ...DEFAULTS[app], on: false } : p; };
  const set = (st, ok, text, extra = {}) => { state = { state: st, ok, text, ...extra }; return state; };

  async function alive(o) {
    if (!o || !o.pid || o.pid === process.pid) return !!o && o.pid === process.pid;
    try { process.kill(o.pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; }
    const r = await run('/bin/ps', ['-p', String(o.pid), '-o', 'comm=']); // zelfde nummer kan na een herstart van de Mac een ander programma zijn
    return !r.ok || !r.text.trim() || !o.exe || path.basename(r.text.trim()) === o.exe;
  }
  async function otherOwner() { const o = readJson('eigenaar.json'); return o && o.app === other && await alive(o) ? o : null; }
  const claim = () => writeJson('eigenaar.json', { app, pid: process.pid, exe: path.basename(process.execPath), at: Date.now() });
  // "ik ben met de tafel bezig": het andere programma vraagt dan eerst of het mag wisselen
  function setBusy(busy) {
    if (!supported || (busy === busyWas && Date.now() - busyAt < 5000)) return;
    busyWas = busy; busyAt = Date.now();
    try { writeJson(`bezig-${app}.json`, { pid: process.pid, exe: path.basename(process.execPath), busy: !!busy, at: Date.now() }); } catch (_) {}
  }
  async function otherBusy() { const b = readJson(`bezig-${other}.json`); return !!(b && b.busy && Date.now() - b.at < 20000 && await alive(b)); }

  async function pick(p) {
    services = parseServices((await run(NS, ['-listnetworkserviceorder'])).text).filter(isWired);
    const link = parseLinks((await run(IFC, [])).text);
    for (const s of services) s.active = link[s.dev] === true;
    if (p.service) return services.find((s) => s.name === p.service && s.active) || null;
    const on = services.filter((s) => s.active);
    if (on.length < 2) return on[0] || null;
    for (const s of on) if (matches(await info(s), p)) return s; // twee kabels: die al goed staat
    return on[0];
  }
  const info = async (s) => parseInfo((await run(NS, ['-getinfo', s.name])).text);

  async function write(s, p, ask) {
    const base = p.mode === 'dhcp' ? ['-setdhcp', s.name] : ['-setmanual', s.name, p.ip, p.mask];
    const tries = p.mode === 'dhcp' ? [base] : p.router ? [[...base, p.router]] : [[...base, ''], base]; // zonder router: internet blijft via wifi lopen
    let text = '';
    for (const a of tries) {
      text = (await run(NS, a)).text.trim();
      for (let i = 0; i < 4; i++) { if (matches(await info(s), p)) return { ok: true }; await new Promise((r) => setTimeout(r, 250)); }
      if (/admin|privilege|authoriz|not permitted/i.test(text)) break;
    }
    if (ask && !FAKE && /admin|privilege|authoriz|not permitted/i.test(text)) { // macOS wil een wachtwoord: alleen bij openen of op een knop, nooit tijdens het bewaken
      const sh = [NS, ...tries[0]].map((x) => `'${String(x).replace(/'/g, `'\\''`)}'`).join(' ');
      await run('/usr/bin/osascript', ['-e', `do shell script "${sh.replace(/[\\"]/g, '\\$&')}" with prompt "${NAMES[app]} wil het netwerk van de kabel goed zetten." with administrator privileges`], 120000);
      if (matches(await info(s), p)) return { ok: true };
    }
    return { ok: false, text };
  }

  // één ronde: kijken of alles klopt en zo niet, herstellen. open = het programma wordt net geopend of er is op de knop gedrukt
  async function round({ open = false } = {}) {
    if (!supported) return set('nvt', null, 'Netwerk wisselen werkt alleen op de Mac');
    const p = profile();
    if (!p.on) return set('uit', null, 'Netwerk wisselen staat uit');
    if (open) { claim(); fails = 0; nextTry = 0; }
    else if (await otherOwner()) { okDev = ''; return set('ander', null, `${NAMES[other]} is als laatste geopend en heeft nu het netwerk`); }
    else if ((readJson('eigenaar.json') || {}).pid !== process.pid) claim(); // het andere programma is dicht: netwerk weer van ons
    if (!FAKE && okDev && p.mode === 'manual' && state.ok && (os.networkInterfaces()[okDev] || []).some((n) => n.address === p.ip && n.netmask === p.mask)) return state; // snel: staat nog goed
    if (!open && Date.now() < nextTry) return state;
    if (!FAKE) nextTry = Date.now() + 5000;
    const s = await pick(p); okDev = '';
    if (!s) return set('geenkabel', null, p.service && !services.some((x) => x.name === p.service) ? `Netwerkadapter "${p.service}" niet gevonden` : 'Geen netwerkkabel ingeprikt. Zodra hij erin zit, zet ' + NAMES[app] + ' het adres goed');
    const cur = await info(s);
    if (matches(cur, p)) { fails = 0; lastFail = ''; okDev = s.dev; return set('ok', true, `Kabel staat goed voor ${NAMES[app]}: ${describe(p)} (${s.name})`, { service: s.name }); }
    const before = readJson('vooraf.json') || {};
    if (!before[s.name] && cur.mode !== 'anders') { before[s.name] = { ...cur, at: Date.now() }; writeJson('vooraf.json', before); }
    const r = await write(s, p, open);
    if (r.ok) {
      fails = 0; lastFail = ''; okDev = s.dev;
      onEvent('herstel', `netwerkkabel (${s.name}) op ${describe(p)} gezet voor ${NAMES[app]}, was ${cur.mode === 'dhcp' ? 'automatisch' + (cur.ip ? ' ' + cur.ip : '') : cur.ip || 'onbekend'}`);
      set('ok', true, `Kabel staat goed voor ${NAMES[app]}: ${describe(p)} (${s.name})`, { service: s.name }); onChange(); return state;
    }
    fails++; nextTry = Date.now() + (fails >= 3 ? 60000 : 10000);
    const why = `netwerkkabel (${s.name}) op ${describe(p)} zetten lukt niet${r.text ? ': ' + r.text.slice(0, 160) : ''}`;
    if (why !== lastFail) { lastFail = why; onEvent('let', why); }
    return set('mislukt', false, why[0].toUpperCase() + why.slice(1), { service: s.name });
  }
  const serial = (fn) => { const r = queue.then(fn); queue = r.catch(() => {}); return r; }; // nooit twee rondes tegelijk
  const tick = (o) => serial(() => round(o).catch((e) => set('mislukt', false, 'Netwerk controleren lukt niet: ' + e.message)));

  function save(patch) {
    const all = readJson('profielen.json') || {}, p = { ...profile() };
    for (const k of ['on', 'mode', 'ip', 'mask', 'service']) if (k in (patch || {})) p[k] = k === 'on' ? !!patch.on : String(patch[k] ?? '').trim();
    const err = checkProfile(p); if (err) return err;
    all[app] = p; writeJson('profielen.json', all); okDev = ''; nextTry = 0; return null;
  }
  // uitzetten en de kabel terugzetten zoals hij stond voor de allereerste wissel
  const restore = () => serial(async () => {
    save({ on: false });
    const before = readJson('vooraf.json') || {}, bad = [];
    const now = parseServices((await run(NS, ['-listnetworkserviceorder'])).text).map((s) => s.name);
    for (const [name, b] of Object.entries(before)) {
      if (!now.includes(name)) continue; // adapter zit er niet in: bewaren voor later
      const r = await write({ name }, b.mode === 'manual' && b.ip ? b : { mode: 'dhcp' }, true);
      if (r.ok) delete before[name]; else bad.push(name);
    }
    writeJson('vooraf.json', before); onChange();
    return set('uit', bad.length ? false : null, bad.length ? `Terugzetten lukt niet voor ${bad.join(', ')}` : 'Netwerk wisselen staat uit, kabel teruggezet zoals hij was');
  });
  const status = () => ({ supported, app, profile: profile(), services: services.map((s) => ({ name: s.name, active: !!s.active })), ...state });
  return { tick, save, restore, status, setBusy, otherOwner, otherBusy };
}

module.exports = { create, checkProfile, parseServices, parseInfo, parseLinks, isWired, sameNet, DEFAULTS };
