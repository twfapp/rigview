// RigView – snelle tests zonder browser: `npm test`. Elke functie hier is pure logica
// (geen venster of 3D nodig). De volledige test in de browser staat in test/e2e.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.performance ??= { now: () => Date.now() };

const rec = await import('../src/core/dmxRecorder.js');
const pc = await import('../src/core/patchCheck.js');
const mvr = await import('../src/io/mvr.js');
const lib = await import('../src/core/library.js');
const pf = await import('../src/io/patchForm.js');

test('DMX-opname: alleen wijzigingen, opslaan en weer openen geeft hetzelfde', () => {
  const r = rec.emptyRecording('test');
  const a = new Uint8Array(512); a[0] = 255;
  assert.equal(rec.addFrame(r, 1, 0, a), true);
  assert.equal(rec.addFrame(r, 1, 25, a), false, 'zelfde frame niet dubbel bewaren');
  const b = a.slice(); b[10] = 128;
  rec.addFrame(r, 1, 50, b);
  rec.addFrame(r, 2, 60, b);
  assert.equal(rec.frameCount(r), 3);
  const back = rec.decodeRecording(rec.encodeRecording(r));
  assert.equal(back.name, 'test');
  assert.equal(rec.frameCount(back), 3);
  assert.equal(back.tracks.get(1)[1].data[10], 128);
  assert.equal(back.tracks.get(2)[0].t, 60);
  const tr = back.tracks.get(1);
  assert.equal(rec.indexAt(tr, -1), -1);
  assert.equal(rec.indexAt(tr, 10), 0);
  assert.equal(rec.indexAt(tr, 50), 1);
  assert.equal(rec.indexAt(tr, 9999), 1);
});

test('Patch-check: lampen zonder data, data zonder lamp, onbekende universe', () => {
  const seen = new Map([[1, new Uint8Array(512)], [3, new Uint8Array(512)]]);
  seen.get(1)[0] = 255;            // lamp 101 op 1.1 krijgt data
  seen.get(1)[99] = 40;            // 1.100: geen lamp
  seen.get(1)[100] = 40;           // 1.101: geen lamp
  const fx = [
    { id: 'a', fid: 101, universe: 1, address: 1, count: 10 },
    { id: 'b', fid: 102, universe: 1, address: 11, count: 10 },
    { id: 'c', fid: 103, universe: 2, address: 1, count: 4 },
    { id: 'd', fid: 104, universe: null, address: null, count: 4 },
  ];
  const r = pc.analyzePatch(fx, seen, new Set([1, 3]));
  const st = Object.fromEntries(r.rows.map((x) => [x.fid, x.status]));
  assert.deepEqual(st, { 101: 'ok', 102: 'none', 103: 'nouni', 104: 'unpatched' });
  assert.deepEqual(r.orphans, [{ universe: 1, from: 100, to: 101 }]);
  assert.deepEqual(r.strangeUnis, [3]);
});

test('MVR: adres en matrix heen en terug', () => {
  assert.deepEqual(mvr.parseMvrAddress('513'), { universe: 2, address: 1 });
  assert.deepEqual(mvr.parseMvrAddress('3.101'), { universe: 3, address: 101 });
  assert.equal(mvr.mvrAbsAddress(2, 1), 513);
  const objs = [
    { id: 't', type: 'truss', position: [0, 6, -2], rotation: [0, 30, 0] },
    { id: 'f', type: 'fixture', parent: 't', position: [1.5, -0.15, 0], rotation: [0, 0, 0], hang: true },
  ];
  const m = mvr.worldMatrix(objs, objs[1]);
  const txt = mvr.toMvrMatrix(m, { hang: true });
  const back = mvr.fromMvrMatrix(mvr.parseMvrMatrix(txt), { fixture: true });
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  back.position.forEach((v, i) => assert.ok(Math.abs(v - p.toArray()[i]) < 1e-3, `positie ${i}`));
  assert.equal(back.hang, true);
  assert.ok(Math.abs(back.rotation[1] - 30) < 0.01, `yaw ${back.rotation}`);
  // MVR-hoogte = three y (Z omhoog), MVR-y = -three z
  const o = txt.match(/\{([^}]*)\}$/)[1].split(',').map(Number);
  assert.ok(Math.abs(o[2] - p.y * 1000) < 0.1 && Math.abs(o[1] + p.z * 1000) < 0.1);
  const stand = mvr.fromMvrMatrix(mvr.parseMvrMatrix(mvr.toMvrMatrix(new THREE.Matrix4(), { hang: false })), { fixture: true });
  assert.equal(stand.hang, false);
  assert.deepEqual(stand.rotation.map((v) => Math.round(v) % 360), [0, 0, 0]);
});

test('Cel-balken worden herkend, gewone lampen niet', () => {
  const bar = { kind: 'led-bar', name: 'Bar 12 RGB', channels: Array.from({ length: 12 }, () => ['red', 'green', 'blue']).flat().map((attr) => ({ attr })) };
  assert.deepEqual(lib.autoCells(bar), { shape: 'pixbar', cells: 12, ledsPerCell: 1, autoCells: true });
  assert.equal(lib.autoCells({ kind: 'led-bar', channels: [{ attr: 'red' }, { attr: 'green' }, { attr: 'blue' }] }), null);
  assert.equal(lib.autoCells({ kind: 'led-par', channels: [{ attr: 'red' }, { attr: 'red' }] }), null);
  assert.equal(lib.autoCells({ ...bar, shape: 'strip' }), null);
  const eight = lib.BUILTIN_TYPES.find((t) => t.id === 'gen-ledbar-8cell-rgbw');
  assert.equal(lib.autoCells(eight), null, 'eigen shape gaat voor');
});

test('Invul-patchlijst: code op het blad', () => {
  for (const [j, p] of [[1, 0], [65535, 63], [12345, 7]]) assert.deepEqual(pf.decodeCode(pf.encodeCode(j, p)), { jobId: j, page: p });
  const bits = pf.encodeCode(12345, 7); bits[3] ^= 1;
  assert.equal(pf.decodeCode(bits), null, 'fout bitje wordt opgemerkt');
  const svg = pf.sheetSvg([{ fid: 1, name: 'Lamp', where: 'Truss 1', universe: 1, address: 1 }], { jobId: 5, page: 0, pages: 1 });
  assert.match(svg, /<svg[^>]+viewBox="0 0 186 212"/);
});

test('Mappen: oude losse bestanden verhuizen naar rigview, zonder iets te overschrijven', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const { makeFolders } = (await import('../electron/folders.cjs')).default;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-map-'));
  const put = (p, t = p) => { const f = path.join(home, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return f; };
  const get = (p) => fs.readFileSync(path.join(home, p), 'utf8');
  const los = put('Documents/A.rigview');
  put('Documents/B.rigview', 'los'); put('Documents/rigview/Shows/B.rigview', 'nieuw');
  put('Documents/A - bouwschema.pdf'); put('Documents/anders.pdf'); put('Documents/rigview/Shows/Artiest/C.rigview');
  put('RigView-backups/A/1.rigview'); put('RigView-updates/geinstalleerd/x.zip'); put('RigView-updates/_to_delete/updates/oud.zip');
  const f = makeFolders(home);
  assert.equal(f.migrate(), true);
  for (const p of ['Shows/A.rigview', 'Bouwschemas/A - bouwschema.pdf', 'Back-ups/A/1.rigview', 'Updates/geinstalleerd/x.zip', '_to_delete/updates/oud.zip']) assert.ok(fs.existsSync(path.join(f.root, p)), p);
  assert.equal(get('Documents/B.rigview'), 'los'); assert.equal(get('Documents/rigview/Shows/B.rigview'), 'nieuw');
  assert.ok(fs.existsSync(path.join(home, 'Documents/anders.pdf')));
  assert.ok(!fs.existsSync(path.join(home, 'RigView-backups')) && !fs.existsSync(path.join(home, 'RigView-updates')));
  assert.equal(f.migrate(), false, 'maar één keer');
  assert.equal(f.resolveShow(los), path.join(f.shows, 'A.rigview'), 'oud pad wijst naar nieuwe plek');
  assert.equal(f.listShows().length, 4);
  assert.equal(f.suggest(f.plots, 'x/y.pdf'), path.join(f.plots, 'x-y.pdf'));
  fs.rmSync(home, { recursive: true, force: true });
});

test('Moving heads: vloeiend naar de nieuwe stand, zonder doorschieten', async () => {
  const { stepAxis, motorSpec } = await import('../src/core/motion.js');
  const spec = motorSpec(540, 2.5);
  const run = (to, dt) => { const ax = { p: 0, v: 0 }; let t = 0, max = 0; while ((ax.p !== to) && t < 10) { stepAxis(ax, to, dt, spec); t += dt; max = Math.max(max, ax.p); } return { t, max }; };
  for (const dt of [1 / 60, 1 / 15, 0.1]) {
    const full = run(540, dt), small = run(10, dt);
    assert.ok(full.t > 2.3 && full.t < 2.9, `hele slag ${full.t}`);
    assert.ok(small.t > 0.1 && small.t < 0.45, `10 graden ${small.t}`);
    assert.ok(full.max <= 540 && small.max <= 10);
  }
  const back = { p: 0, v: 200 }; // omkeren tijdens het draaien: eerst afremmen
  stepAxis(back, -90, 1 / 60, spec); assert.ok(back.p > 0 && back.v < 200);
  for (let i = 0; i < 200; i++) stepAxis(back, -90, 1 / 60, spec);
  assert.equal(back.p, -90);
});

test('Startpositie, verschuiving en omkeren', async () => {
  const D = await import('../src/core/dmx.js'); const S = await import('../src/core/store.js');
  S.loadDoc(S.emptyDoc());
  const t = [...S.state.types.values()].find((x) => x.kind.startsWith('moving') && x.channels.some((c) => c.attr === 'pan'));
  const o = { id: 'mh', type: 'fixture', typeId: t.id, universe: 1, address: 1, homePan: 90, homeTilt: -40, tiltInvert: true, panOffset: 10 };
  const at = () => { const f = D.fixtureOutput(o, 0); return [Math.round(f.pan), Math.round(f.tilt)]; };
  D.universes.clear();
  assert.deepEqual(at(), [100, 40], 'zonder DMX op de startpositie');
  const d = new Uint8Array(512);
  D.ingestFrames([{ proto: 'sacn', universe: 1, data: d }]);
  assert.deepEqual(at(), [100, 40], 'tafel stuurt alleen nullen: niet tegen de eindstand');
  const ch = (a) => t.channels.findIndex((c) => c.attr === a);
  d[ch('pan')] = 255; if (ch('panFine') >= 0) d[ch('panFine')] = 255;
  D.ingestFrames([{ proto: 'sacn', universe: 1, data: d }]);
  assert.deepEqual(at(), [Math.round(t.pan / 2 + 10), Math.round(t.tilt / 2)], 'met DMX: tafel is de baas, verschuiving telt mee');
  assert.deepEqual(D.stageToDesk(o, 100, 40), { pan: 90, tilt: -40 });
  D.universes.clear();
});

test('Netwerkkaart automatisch kiezen', async () => {
  const { pickCard, usableCards } = (await import('../electron/dmx.cjs')).default;
  const v4 = (address, netmask) => [{ family: 'IPv4', address, netmask, internal: address.startsWith('127') }];
  const cards = usableCards({ lo0: v4('127.0.0.1', '255.0.0.0'), utun3: v4('10.8.0.2', '255.255.255.0'), en0: v4('192.168.1.20', '255.255.255.0'), en7: v4('10.0.0.2', '255.0.0.0') });
  assert.deepEqual(cards.map((c) => c.name), ['en0', 'en7']);
  assert.equal(pickCard(cards, { source: '10.0.0.1' }).name, 'en7', 'waar de DMX vandaan komt');
  assert.equal(pickCard(cards, { source: '192.168.1.5', prefer: '10.0.0.2' }).name, 'en0', 'echte DMX gaat voor');
  assert.equal(pickCard(cards, { prefer: '10.0.0.2' }).name, 'en7', 'de kabel van RigView');
  assert.equal(pickCard(cards).name, 'en0');
  assert.equal(pickCard([]), null);
});
