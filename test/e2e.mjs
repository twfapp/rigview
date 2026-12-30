// RigView – volledige testronde in een echte browser (Chromium via Playwright).
// Start zelf een Vite-server, opent de app en test: opstarten, cel-balken, DMX opnemen/afspelen,
// patch-check, MVR heen en terug, tour (main + extra zaal, tourboek) en de invul-patchlijst
// (afdrukken, invullen, als foto en als PDF weer inlezen).
//
// Draaien: `npm run test:e2e`  (eenmalig nodig: `npx playwright install chromium`)
// Screenshots komen in test/out/.
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'test', 'out');
mkdirSync(out, { recursive: true });

let chromium;
try { ({ chromium } = await import('playwright')); } catch {
  try { ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')); } catch { console.error('Playwright ontbreekt: npm i -D playwright && npx playwright install chromium'); process.exit(2); }
}

const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log(`${ok ? '✓' : '✗'} ${name}${info ? ` – ${info}` : ''}`); };

const server = await createServer({ root, logLevel: 'error', server: { port: 5300 + Math.floor(Math.random() * 400), strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });

try {
  await page.goto(url);
  await page.getByText('Nieuwe lege show').first().click({ timeout: 20000 });
  await page.waitForTimeout(800);
  check('App start op', await page.evaluate(() => !!window.__rv?.state?.doc));

  // ---------- rig opbouwen ----------
  const setup = await page.evaluate(async () => {
    const S = await import('/src/core/store.js');
    const { state } = S;
    state.doc.customTypes.push({ id: 'test-bar12', name: 'Test bar 12 RGB · 36 kanalen', manufacturer: 'Test', kind: 'led-bar', beam: { min: 20, max: 20 }, lumens: 3000, channels: Array.from({ length: 12 }, () => ['red', 'green', 'blue']).flat().map((attr) => ({ attr })), physical: { width: 1000, height: 100, depth: 100 } });
    S.rebuildTypes();
    const [tr] = S.addObjects([{ type: 'truss', name: 'Truss 1', length: 6, size: 0.29, style: 'box', color: '#b9bec6', position: [0, 6, -1] }]);
    S.addObjects([
      { type: 'fixture', typeId: 'test-bar12', fid: 101, parent: tr.id, position: [-1.5, -0.15, 0], hang: true, universe: 1, address: 1 },
      { type: 'fixture', typeId: 'gen-ledbar-8cell-rgbw', fid: 102, parent: tr.id, position: [0, -0.15, 0], hang: true, universe: 1, address: 37 },
      { type: 'fixture', typeId: 'gen-dimmer-par64', fid: 103, parent: tr.id, position: [1.5, -0.15, 0], hang: true, universe: 1, address: 69 },
      { type: 'fixture', typeId: 'gen-dimmer-par64', fid: 104, position: [2, 0, 2], hang: false, universe: 2, address: 1 },
    ]);
    await new Promise((r) => setTimeout(r, 400));
    const t = state.types.get('test-bar12');
    const v = window.__rv.viewport.views.get(state.doc.objects.find((o) => o.fid === 101).id);
    return { shape: t.shape, cells: t.cells, heads: v?.subs?.length ?? v?.heads?.length ?? null, n: state.doc.objects.length };
  });
  check('Cel-balk wordt herkend (12 cellen)', setup.shape === 'pixbar' && setup.cells === 12, JSON.stringify(setup));

  // ---------- DMX opnemen en afspelen ----------
  const recRes = await page.evaluate(async () => {
    const D = await import('/src/core/dmx.js');
    const R = await import('/src/core/dmxRecorder.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    R.startRecording();
    for (let i = 0; i < 10; i++) { const d = new Uint8Array(512); d[0] = i * 25; d[68] = 255 - i * 20; D.ingestFrames([{ proto: 'sacn', universe: 1, data: d }]); await wait(30); }
    R.stopRecording();
    const n = R.frameCount(R.recorder.rec), dur = R.recorder.rec.duration;
    // live invoer tijdens afspelen moet genegeerd worden
    R.recorder.loop = false;
    R.seek(0);
    const at0 = D.universes.get(1).data[0];
    D.ingestFrames([{ proto: 'sacn', universe: 1, data: new Uint8Array(512).fill(7) }]);
    const blocked = D.universes.get(1).data[0] === at0;
    R.play();
    await wait(dur + 250);
    const end = D.universes.get(1).data[0];
    const mode = R.recorder.mode;
    const bytes = R.encodeRecording(R.recorder.rec);
    const back = R.decodeRecording(bytes);
    R.stopPlayback();
    D.ingestFrames([{ proto: 'sacn', universe: 1, data: new Uint8Array(512).fill(9) }]);
    return { n, dur: Math.round(dur), at0, blocked, end, mode, size: bytes.length, back: R.frameCount(back), liveAgain: D.universes.get(1).data[0] === 9 };
  });
  check('DMX-opname: frames bewaard', recRes.n === 10, `${recRes.n} frames, ${recRes.dur} ms, bestand ${recRes.size} bytes`);
  check('DMX-opname: begin van de opname staat er bij positie 0', recRes.at0 === 0);
  check('DMX-opname: Hog-DMX genegeerd tijdens afspelen', recRes.blocked);
  check('DMX-opname: speelt tot het einde', recRes.end === 225 && recRes.mode === 'paused', `einde ${recRes.end}, stand ${recRes.mode}`);
  check('DMX-opname: opslaan en openen', recRes.back === recRes.n);
  check('DMX-opname: na stop weer live', recRes.liveAgain);
  await page.evaluate(() => import('/src/ui/docks.js').then((m) => m.showPanel('rec')));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'opname.png') });

  // ---------- patch-check ----------
  const pcRes = await page.evaluate(async () => {
    const D = await import('/src/core/dmx.js');
    const P = await import('/src/core/patchCheck.js');
    P.startCheck();
    const d = new Uint8Array(512); d[0] = 255; d[36] = 255; d[300] = 100; // 101 en 102 krijgen data, 103 niet; 1.301 zonder lamp
    D.ingestFrames([{ proto: 'sacn', universe: 1, data: d }, { proto: 'sacn', universe: 7, data: new Uint8Array(512).fill(1) }]);
    await new Promise((r) => setTimeout(r, 400));
    const r = P.currentResult();
    return { st: Object.fromEntries(r.rows.map((x) => [x.fid, x.status])), orphans: r.orphans, strange: r.strangeUnis };
  });
  check('Patch-check: status per lamp', pcRes.st[101] === 'ok' && pcRes.st[102] === 'ok' && pcRes.st[103] === 'none' && pcRes.st[104] === 'nouni', JSON.stringify(pcRes.st));
  check('Patch-check: data zonder lamp + vreemde universe', pcRes.orphans.some((o) => o.universe === 1 && o.from === 301) && pcRes.strange.includes(7), JSON.stringify(pcRes.orphans));
  await page.evaluate(() => import('/src/ui/docks.js').then((m) => m.showPanel('pcheck')));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'patch-check.png') });
  await page.evaluate(async () => { (await import('/src/core/patchCheck.js')).stopCheck(); });

  // ---------- MVR heen en terug ----------
  const mvrRes = await page.evaluate(async () => {
    const S = await import('/src/core/store.js');
    const M = await import('/src/io/mvr.js');
    const A = await import('/src/app/actions/mvr.js');
    const before = S.fixtures().map((f) => { const m = M.worldMatrix(S.state.doc.objects, f); return { fid: f.fid, t: f.typeId, u: f.universe, a: f.address, hang: f.hang !== false, p: [m.elements[12], m.elements[13], m.elements[14]] }; });
    const { zip } = M.buildMvr(S.state.doc.objects, S.getType, { name: 'Test' });
    const keep = JSON.parse(JSON.stringify(S.state.doc));
    S.loadDoc({ ...S.emptyDoc(), customTypes: keep.customTypes });
    A.importMvrBytes(zip, 'test.mvr');
    document.querySelector('.modal-bg')?.remove();
    const after = S.fixtures().map((f) => ({ fid: f.fid, u: f.universe, a: f.address, hang: f.hang, p: f.position, typeId: f.typeId }));
    const trusses = S.state.doc.objects.filter((o) => o.type === 'truss').map((o) => ({ L: o.length, p: o.position, r: o.rotation }));
    S.loadDoc(keep);
    let maxErr = 0, same = true;
    for (const b of before) {
      const a = after.find((x) => x.fid === b.fid);
      if (!a || a.u !== b.u || a.a !== b.a || a.hang !== b.hang || a.typeId !== b.t) { same = false; continue; }
      maxErr = Math.max(maxErr, ...a.p.map((v, i) => Math.abs(v - b.p[i])));
    }
    return { n: after.length, same, maxErr, trusses, types: after.map((x) => x.typeId) };
  });
  check('MVR: lampen met type, patch en hangen heen en terug', mvrRes.n === 4 && mvrRes.same, JSON.stringify(mvrRes.types));
  check('MVR: posities kloppen', mvrRes.maxErr < 0.002, `max afwijking ${(mvrRes.maxErr * 1000).toFixed(2)} mm`);
  check('MVR: truss komt mee', mvrRes.trusses.length === 1 && Math.abs(mvrRes.trusses[0].L - 6) < 0.01, JSON.stringify(mvrRes.trusses));

  // ---------- tour + tourboek ----------
  const tourRes = await page.evaluate(async () => {
    const S = await import('/src/core/store.js');
    const T = await import('/src/ui/tourPanel.js');
    const t = T.tour();
    const master = t.versions[0];
    master.objects = JSON.parse(JSON.stringify(S.state.doc.objects));
    const v = { id: 'zaal1', name: 'Carré', city: 'Amsterdam', date: '2027-01-15', notes: 'Laaddeur achter', objects: JSON.parse(JSON.stringify(S.state.doc.objects)), customTypes: JSON.parse(JSON.stringify(S.state.doc.customTypes)) };
    t.versions.push(v);
    T.switchTo('zaal1');
    const f103 = S.fixtures().find((f) => f.fid === 103);
    S.removeObjects([f103.id]);
    const f104 = S.fixtures().find((f) => f.fid === 104);
    S.updateObject(f104.id, { address: 101 });
    T.switchTo('master');
    const html = window.__rv.printHtml({ only: ['cover', 'plot', 'truss', 'maten', 'fixtures', 'patch', 'tour'] });
    return { html: await html, versions: T.tour().versions.length };
  });
  writeFileSync(path.join(out, 'tourboek.html'), tourRes.html);
  check('Tourboek: paklijst en zaalblad', /Tour: paklijst/.test(tourRes.html) && /Zaal: Carré/.test(tourRes.html) && /Ontbreekt/.test(tourRes.html), `${(tourRes.html.match(/class="sheet"/g) || []).length} bladen`);
  const tb = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  await tb.setContent(tourRes.html);
  await tb.pdf({ path: path.join(out, 'tourboek.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  await tb.close();

  // ---------- invul-patchlijst: afdrukken, invullen, inscannen ----------
  const form = await page.evaluate(async () => {
    const P = await import('/src/io/printPlan.js');
    const { FORM } = await import('/src/io/patchForm.js');
    const S = await import('/src/core/store.js');
    const rows = P.patchFormRows();
    const pages = [rows];
    const jobId = 4242;
    S.state.doc.patchForms = [{ jobId, date: '', version: 'master', versionName: 'Main', pages: pages.map((p) => p.map((r) => ({ id: r.id, fid: r.fid, universe: r.universe, address: r.address }))) }];
    return { html: P.buildPrintHtml({ only: ['none'], patchForm: { jobId, pages } }), rows: rows.map((r) => r.fid), FORM };
  });
  // invullen zoals met pen: rij 0 = OK, rij 1 = ander adres 2.205, rij 2 = weg, rij 3 leeg
  const F = form.FORM;
  const y = (i) => F.y0 + i * F.rowH + F.rowH / 2;
  const blob = (x, yy) => `<circle cx="${x}" cy="${yy}" r="${F.bubbleR * 0.95}" fill="#1a1a2a"/>`;
  const gx = (k, d) => { const g = F.groups.find((q) => q.key === k); return g.x + d * F.pitch; };
  const marks = [blob(F.ok, y(0)), blob(gx('ut', 0), y(1)), blob(gx('uu', 2), y(1)), blob(gx('ah', 2), y(1)), blob(gx('at', 0), y(1)), blob(gx('au', 5), y(1)), blob(F.gone, y(2))].join('');
  const filled = form.html.replace(/(<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 186 212"[^>]*>)/, `$1`).replace('</svg></div><div class="tb">', `${marks}</svg></div><div class="tb">`);
  writeFileSync(path.join(out, 'patchlijst.html'), filled);
  const fp = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  await fp.setContent(filled);
  await fp.pdf({ path: path.join(out, 'patchlijst-ingevuld.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  // 'foto': scheef en met wat schaduw, zoals een telefoonfoto
  await fp.addStyleTag({ content: 'body{background:#d8d4cc} .sheet{transform: perspective(1600px) rotateX(4deg) rotate(-3deg) scale(.9); transform-origin: 50% 50%; background:#f4f1ea; box-shadow: 0 0 40px rgba(0,0,0,.4)}' });
  await fp.screenshot({ path: path.join(out, 'patchlijst-foto.jpg'), type: 'jpeg', quality: 80, fullPage: true });
  await fp.close();
  const { readFileSync } = await import('node:fs');
  const scan = async (file) => page.evaluate(async ({ name, b64 }) => {
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const A = await import('/src/app/actions/scanPatch.js');
    const { sheets, failed } = await A.readScans([{ name, data: u.buffer }]);
    if (!sheets.length) return { failed };
    const p = A.proposals(sheets);
    return { failed, kinds: p.rows.map((r) => [r.fid, r.kind, r.read ? `${r.read.universe}.${r.read.address}` : '']) };
  }, { name: path.basename(file), b64: readFileSync(file).toString('base64') });
  for (const f of ['patchlijst-foto.jpg', 'patchlijst-ingevuld.pdf']) {
    const r = await scan(path.join(out, f));
    const k = Object.fromEntries((r.kinds || []).map(([fid, kind, read]) => [fid, read ? `${kind} ${read}` : kind]));
    const want = { [form.rows[0]]: 'ok', [form.rows[1]]: 'changed 2.205', [form.rows[2]]: 'gone', [form.rows[3]]: 'empty' };
    check(`Invul-patchlijst inscannen (${f.endsWith('.pdf') ? 'PDF' : 'scheve foto'})`, JSON.stringify(k) === JSON.stringify(want), JSON.stringify(k) + (r.failed?.length ? ` fout: ${r.failed}` : ''));
  }

  // ---------- instrumenten en podiumplan ----------
  const props = await page.evaluate(async () => {
    const S = await import('/src/core/store.js');
    const { PROPS } = await import('/src/core/props.js');
    const P = await import('/src/io/printPlan.js');
    const A = await import('/src/app/actions/place.js');
    const keep = JSON.parse(JSON.stringify(S.state.doc));
    const bad = [];
    for (const style of Object.keys(PROPS)) {
      const o = await A.addItem({ kind: 'object', type: 'prop', style });
      const v = window.__rv.viewport.views.get(o.id);
      let solid = 0, nan = false;
      v?.root.traverse((m) => { if (m.userData.solid) { solid++; nan ||= m.geometry.attributes.position.array.some((x) => !Number.isFinite(x)); } });
      if (o.style !== style || !solid || nan || !o.name.startsWith(PROPS[style].name)) bad.push(style);
    }
    await A.addItem({ kind: 'object', type: 'person', style: 'sit' });
    const html = P.buildPrintHtml({ only: ['podium', 'plot'] });
    const sat = S.state.doc.objects.at(-1).style;
    S.loadDoc(keep);
    return { bad, n: Object.keys(PROPS).length, plan: /Podiumplan/.test(html) && /Vleugel \(klep open\) 1/.test(html) && !/NaN|undefined/.test(html), sat, without: /Podiumplan/.test(P.buildPrintHtml({ only: ['podium'] })) };
  });
  check('Instrumenten: elk 3D-model wordt gebouwd', props.bad.length === 0 && props.sat === 'sit', `${props.n} soorten ${props.bad.join(', ')}`);
  check('Podiumplan: tekening en lijst in de PDF', props.plan && !props.without);

  // lichtplot: zaallicht ver weg maakt de tekening niet klein, lampnamen per truss staan erbij, podiumplan heeft namen
  const plan = await page.evaluate(async () => {
    const S = await import('/src/core/store.js');
    const P = await import('/src/io/printPlan.js');
    const keep = JSON.parse(JSON.stringify(S.state.doc));
    const scale = () => +/Schaal<\/span><span class="v">1:(\d+)/.exec(P.buildPrintHtml({ only: ['plot'] }))[1];
    const before = scale();
    S.addObjects([{ type: 'fixture', typeId: 'gen-house-led', fid: 900, position: [0, 6, 40], hang: true, universe: 9, address: 1 },
      { type: 'person', name: 'Erik (zang)', position: [0, 0, 0] }, { type: 'prop', style: 'wedge', name: 'Monitor Erik 1', position: [0, 0, 1] }, { type: 'box', name: 'Pedalboard Erik', width: 0.45, depth: 0.3, height: 0.06, position: [0.6, 0, 0.6] }]);
    await new Promise((r) => setTimeout(r, 200));
    const after = scale(), html = P.buildPrintHtml({ only: ['plot', 'podium'] });
    S.loadDoc(keep);
    return { before, after, lamps: /Truss 1[\s\S]*1× Test Test bar 12 RGB[\s\S]*101/.test(html), names: />ERIK</.test(html) && />Monitor</.test(html) && />Pedalboard</.test(html), clean: !/NaN|undefined/.test(html) };
  });
  check('Lichtplot blijft groot en podiumplan heeft namen', plan.after === plan.before && plan.lamps && plan.names && plan.clean, JSON.stringify(plan));

  // bouwschema: alle bladen staan aan, ook als er ooit een kleinere keuze bewaard is of vorige keer iets uit stond
  const picks = await page.evaluate(async () => {
    const { setPref } = await import('/src/core/prefs.js');
    const P = await import('/src/io/printPlan.js');
    setPref('print', { sections: ['maten'] });
    const boxes = () => [...document.querySelectorAll('.print-secs input')];
    const close = () => document.querySelector('.modal-bg')?.remove();
    await P.printPlan(); const first = boxes().every((b) => b.checked), n = boxes().length; boxes()[1].click(); close();
    await P.printPlan(); const again = boxes().every((b) => b.checked); close();
    await P.printPlan({ only: ['maten', 'truss'] }); const preset = boxes().filter((b) => b.checked).length; close();
    return { first, again, preset, n };
  });
  check('Bouwschema: plot en alle andere bladen staan standaard aan', picks.first && picks.again && picks.n >= 7 && picks.preset === 2, JSON.stringify(picks));

  // ---------- patch snel aanpassen ----------
  await page.evaluate(() => import('/src/ui/docks.js').then((m) => m.showPanel('patch')));
  await page.waitForTimeout(400);
  const adr = page.locator('table.grid input[data-key="address"]');
  await adr.nth(0).click();
  await page.keyboard.type('5.201'); await page.keyboard.press('Enter');
  await page.keyboard.type('300'); await page.keyboard.press('Enter');
  await page.keyboard.type('onzin'); await page.keyboard.press('Enter');
  const pt = await page.evaluate(() => import('/src/core/store.js').then((S) => ({ a: S.fixtures().sort((x, y) => x.fid - y.fid).slice(0, 3).map((f) => `${f.universe}.${f.address}`), row: document.querySelector('table.grid tbody tr').innerText.replace(/\s+/g, ' '), focus: [...document.querySelectorAll('table.grid tbody tr')].indexOf(document.activeElement.closest('tr')) })));
  check('Patch: doortypen met Enter', pt.a[0] === '5.201' && /\.300$/.test(pt.a[1]) && pt.a[2] === '1.69' && pt.focus === 3 && / 236 /.test(` ${pt.row} `), JSON.stringify(pt));
  await page.screenshot({ path: path.join(out, 'patch.png') });
  await page.keyboard.press('Escape');

  // ---------- moving heads: startpositie en vloeiend bewegen ----------
  const mh = await page.evaluate(async () => {
    const S = await import('/src/core/store.js'), D = await import('/src/core/dmx.js'), M = await import('/src/core/motion.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    S.setSetting('viewMode', 'stage');
    const t = [...S.state.types.values()].find((x) => x.kind === 'moving-spot');
    const [a, b] = S.addObjects([0, 1].map((i) => ({ type: 'fixture', typeId: t.id, fid: 951 + i, position: [i * 2 - 1, 4, 0], hang: true, universe: 20, address: 1 + i * 100 })));
    S.select([a.id, b.id]);
    await (await import('/src/ui/docks.js')).showPanel('props');
    await wait(600);
    const box = document.querySelector('[data-sec=motion]');
    const inp = box.querySelectorAll('.num input');
    const type = async (i, v) => { const el = document.querySelectorAll('[data-sec=motion] .num input')[i]; el.focus(); el.value = v; el.dispatchEvent(new Event('change')); el.blur(); await wait(300); };
    await type(0, '90'); await type(1, '-30');
    await wait(2500);
    const home = [a, b].map((o) => M.headAt(o.id));
    const yoke = window.__rv.viewport.views.get(a.id).yoke.rotation;
    const ch = (x) => t.channels.findIndex((c) => c.attr === x);
    const d = new Uint8Array(512); d[ch('pan')] = 255; d[ch('tilt')] = 128;
    const send = setInterval(() => D.ingestFrames([{ proto: 'sacn', universe: 20, data: d }]), 100);
    const path = []; for (let i = 0; i < 40; i++) { await wait(100); path.push(M.headAt(a.id).pan); }
    clearInterval(send);
    const goal = D.fixtureOutput(S.getObj(a.id), 0).pan;
    const yokeDeg = Math.max(Math.abs(yoke.y), Math.abs(yoke.z)) * 180 / Math.PI;
    return { n: inp.length, home, path: path.map(Math.round), goal, yokeDeg };
  });
  check('Startpositie voor meerdere moving heads tegelijk', mh.n === 4 && mh.home.every((x) => x.pan === 90 && x.tilt === -30), JSON.stringify(mh.home));
  check('Moving head draait vloeiend naar de nieuwe stand', mh.path.some((p) => p > 95 && p < mh.goal - 5) && Math.abs(mh.path.at(-1) - mh.goal) < 1 && Math.abs(mh.yokeDeg - mh.goal) < 1 && mh.path.every((p, i) => !i || p >= mh.path[i - 1]), `${mh.path.slice(0, 25).join(' ')} → ${Math.round(mh.goal)}`);
  await page.screenshot({ path: path.join(out, 'movinghead.png') });

  // ---------- vensters bekijken ----------
  await page.evaluate(() => import('/src/ui/docks.js').then((m) => m.showPanel('tour')));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'tour.png') });
  check('Geen fouten in de console', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('Testronde liep vast', false, e.stack || e.message);
} finally {
  await browser.close();
  await server.close();
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} van ${results.length} goed`);
process.exit(bad.length ? 1 : 0);
