// RigView – Ingevulde patchlijst inlezen (scan of foto). Leest de rondjes op de invul-patchlijst
// (io/patchForm.js), laat zien wat er anders is dan in RigView en past het na akkoord toe.
import { state, getObj, fixtures, updateMany, removeObjects } from '../../core/store.js';
import { readSheet } from '../../io/patchForm.js';
import { h, toast, modal } from '../../ui/dom.js';

// ---------- bestanden → beelden ----------
async function pdfPages(data) {
  const pdfjs = await import('pdfjs-dist');
  if (!globalThis.pdfjsWorker) globalThis.pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs'); // zonder aparte worker (CSP)
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, disableFontFace: true }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const v0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(4, 1700 / v0.width) });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp, canvas: c }).promise;
    out.push(g.getImageData(0, 0, c.width, c.height));
  }
  return out;
}

async function imagePage(data, type) {
  const bmp = await createImageBitmap(new Blob([data], { type: type || 'image/jpeg' }));
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return [g.getImageData(0, 0, c.width, c.height)];
}

export async function readScans(files) {
  const sheets = [];
  const failed = [];
  for (const f of files) {
    try {
      const imgs = /\.pdf$/i.test(f.name) ? await pdfPages(f.data) : await imagePage(f.data, /\.png$/i.test(f.name) ? 'image/png' : 'image/jpeg');
      imgs.forEach((img, i) => { const r = readSheet(img); if (r) sheets.push({ ...r, file: f.name }); else failed.push(`${f.name}${imgs.length > 1 ? ` blad ${i + 1}` : ''}`); });
    } catch (e) { failed.push(`${f.name}: ${e.message}`); }
  }
  return { sheets, failed };
}

// ---------- scan-uitkomst → voorstel ----------
// geeft per lamp: { id, fid, planned, read, kind: ok | changed | gone | unclear | empty | missing }
export function proposals(sheets) {
  const jobs = new Map((state.doc.patchForms || []).map((j) => [j.jobId, j]));
  const out = [];
  const unknown = [];
  for (const s of sheets) {
    const job = jobs.get(s.jobId);
    if (!job || !job.pages[s.page]) { unknown.push(s.file); continue; }
    job.pages[s.page].forEach((p, i) => {
      const r = s.rows[i] || { empty: true };
      const obj = getObj(p.id) || fixtures().find((f) => f.fid === p.fid);
      const base = { id: obj?.id || null, fid: p.fid, planned: p, cur: obj ? { universe: obj.universe, address: obj.address } : null, job };
      if (!obj) return out.push({ ...base, kind: 'missing' });
      if (r.unclear) return out.push({ ...base, kind: 'unclear' });
      if (r.gone) return out.push({ ...base, kind: 'gone' });
      if (r.address != null || r.universe != null) {
        const u = r.universe != null && r.universe > 0 ? r.universe : obj.universe;
        const a = r.address;
        if (!(a >= 1 && a <= 512) || !(u >= 1)) return out.push({ ...base, kind: 'unclear', read: { universe: u, address: a } });
        if (u === obj.universe && a === obj.address) return out.push({ ...base, kind: 'ok' });
        return out.push({ ...base, kind: 'changed', read: { universe: u, address: a } });
      }
      if (r.ok) return out.push({ ...base, kind: 'ok' });
      out.push({ ...base, kind: 'empty' });
    });
  }
  return { rows: out, unknown };
}

const KIND = { ok: ['Klopt', 'ok'], changed: ['Ander adres', 'warn'], gone: ['Weg', 'bad'], unclear: ['Onduidelijk', 'bad'], empty: ['Niet ingevuld', 'info'], missing: ['Lamp niet meer in RigView', 'info'] };
const ua = (x) => (x && x.universe && x.address ? `${x.universe}.${x.address}` : '—');

function review({ rows, unknown }, failed) {
  const apply = new Set(rows.filter((r) => r.kind === 'changed').map((r) => r.id));
  const remove = new Set();
  const job = rows[0]?.job;
  const T = state.doc.tour;
  const otherVersion = job && T && job.version !== T.active;
  const count = (k) => rows.filter((r) => r.kind === k).length;
  const body = h('div', { class: 'scan-review' },
    h('p', {}, `${rows.length} lampen gelezen: ${count('ok')} kloppen, ${count('changed')} ander adres, ${count('gone')} weg, ${count('unclear')} onduidelijk, ${count('empty')} niet ingevuld.`),
    otherVersion ? h('p', { class: 'warn' }, `Let op: deze lijst is gemaakt voor "${job.versionName || job.version}", maar nu staat "${T.versions.find((v) => v.id === T.active)?.name}" open. Wissel eerst in het venster Tour naar die zaal.`) : null,
    failed.length ? h('p', { class: 'warn' }, `Niet te lezen: ${failed.join(', ')}. Scan opnieuw (recht, met alle vier de zwarte hoekblokjes in beeld).`) : null,
    unknown.length ? h('p', { class: 'warn' }, `Onbekende lijst in ${unknown.join(', ')} (niet gemaakt vanuit dit showbestand).`) : null,
    h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nr'), h('th', {}, 'Gepland'), h('th', {}, 'Gelezen'), h('th', {}, 'Uitkomst'), h('th', {}, 'Toepassen'))),
      h('tbody', {}, ...rows.filter((r) => r.kind !== 'ok').map((r) => h('tr', {},
        h('td', {}, String(r.fid ?? '')), h('td', {}, ua(r.cur || r.planned)), h('td', {}, r.read ? ua(r.read) : r.kind === 'gone' ? 'weg' : '—'),
        h('td', {}, h('span', { class: `tag ${KIND[r.kind][1]}` }, KIND[r.kind][0])),
        h('td', {}, r.kind === 'changed' ? h('input', { type: 'checkbox', checked: true, onchange: (e) => (e.target.checked ? apply.add(r.id) : apply.delete(r.id)) })
          : r.kind === 'gone' ? h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? remove.add(r.id) : remove.delete(r.id)) }), 'verwijderen') : null))))));
  modal({
    title: 'Ingevulde patchlijst', wide: true, body,
    actions: [{ label: 'Annuleren' }, { label: 'Toepassen', primary: true, onClick: () => {
      if (otherVersion) { toast('Wissel eerst naar de juiste zaal'); return false; }
      const ch = rows.filter((r) => r.kind === 'changed' && apply.has(r.id));
      if (ch.length) updateMany(ch.map((r) => r.id), (o) => { const r = ch.find((x) => x.id === o.id); return { universe: r.read.universe, address: r.read.address }; }, { label: 'Patch uit scan' });
      if (remove.size) removeObjects([...remove]);
      toast(`${ch.length} adres${ch.length === 1 ? '' : 'sen'} aangepast${remove.size ? `, ${remove.size} lamp${remove.size === 1 ? '' : 'en'} verwijderd` : ''}`);
    } }],
  });
}

export async function scanPatchForm(files = null) {
  if (!files) {
    if (window.rigview?.importFile) {
      files = await window.rigview.importFile({ title: 'Ingevulde patchlijst inlezen (scan of foto)', multi: true, filters: [{ name: 'Scan of foto', extensions: ['pdf', 'jpg', 'jpeg', 'png'] }] });
    } else {
      files = await new Promise((res) => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.pdf,.jpg,.jpeg,.png';
        inp.onchange = async () => res(await Promise.all([...inp.files].map(async (f) => ({ name: f.name, data: await f.arrayBuffer() }))));
        inp.click();
      });
    }
  }
  if (!files || !files.length) return null;
  toast('Scan wordt gelezen…');
  const { sheets, failed } = await readScans(files);
  if (!sheets.length) { toast(`Geen patchlijst gevonden${failed.length ? ` (${failed.join(', ')})` : ''}. Staan alle vier de zwarte hoekblokjes in beeld?`, 7000); return null; }
  const res = proposals(sheets);
  review(res, failed);
  return res;
}
