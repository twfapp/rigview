// RigView – Vensters Opname (DMX opnemen/terugspelen) en Patch-check (live patch controleren).
import { h, clear, toast, modal } from './dom.js';
import { on, select, getObj } from '../core/store.js';
import { ctx } from '../app/context.js';
import { registerPanel, renderPanel, isPanelShown } from './docks.js';
import { recorder, startRecording, stopRecording, play, pause, stopPlayback, seek, setRecording, frameCount, encodeRecording, decodeRecording } from '../core/dmxRecorder.js';
import { check, startCheck, stopCheck, currentResult, initPatchCheck } from '../core/patchCheck.js';

const tm = (ms) => { const s = Math.max(0, Math.round(ms / 100) / 10); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };

// ---------- bestand ----------
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }

export async function saveRecording() {
  if (!recorder.rec || !frameCount(recorder.rec)) return toast('Nog geen opname');
  const bytes = encodeRecording(recorder.rec);
  const name = `${recorder.rec.name.replace(/[/:\\]+/g, '-')}.rvdmx`;
  if (window.rigview?.exportFile) return window.rigview.exportFile({ defaultName: name, data: b64(bytes), encoding: 'base64', filters: [{ name: 'RigView DMX-opname', extensions: ['rvdmx'] }] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function openRecording() {
  const load = (name, data) => {
    try { const rec = decodeRecording(data); if (!rec.name) rec.name = name; setRecording(rec); toast(`${rec.name} geladen (${tm(rec.duration)})`); } catch (e) { toast(`Openen lukte niet: ${e.message}`, 5000); }
  };
  if (window.rigview?.importFile) {
    const r = await window.rigview.importFile({ title: 'DMX-opname openen', filters: [{ name: 'RigView DMX-opname', extensions: ['rvdmx'] }] });
    if (r) load(r.name, r.data);
    return;
  }
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.rvdmx';
  inp.onchange = async () => { const f = inp.files[0]; if (f) load(f.name, await f.arrayBuffer()); };
  inp.click();
}

// ---------- venster Opname ----------
function renderRec(el) {
  clear(el); el.classList.add('pane');
  const r = recorder.rec;
  const n = r ? frameCount(r) : 0;
  const mode = recorder.mode;
  const btn = (label, fn, cls = 'btn', on = true) => h('button', { class: cls, disabled: !on, onclick: fn }, label);
  el.append(h('div', { class: 'rec-head' },
    mode === 'recording'
      ? btn('■ Stop opname', stopRecording, 'btn danger')
      : btn('● Opnemen', () => { if (!n) return startRecording(); modal({ title: 'Nieuwe opname?', body: h('p', {}, 'De huidige opname wordt overschreven. Sla hem eerst op als je hem wilt bewaren.'), actions: [{ label: 'Annuleren' }, { label: 'Opslaan…', onClick: () => { saveRecording(); } }, { label: 'Overschrijven', danger: true, onClick: startRecording }] }); }, 'btn rec-btn'),
    mode === 'playing' ? btn('❚❚ Pauze', pause) : btn('▶ Afspelen', play, 'btn primary', n > 0 && mode !== 'recording'),
    btn('Stop', stopPlayback, 'btn', mode === 'playing' || mode === 'paused'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: recorder.loop, onchange: (e) => { recorder.loop = e.target.checked; } }), 'Herhalen'),
    h('select', { class: 'inp', style: { width: 'auto' }, onchange: (e) => { recorder.speed = +e.target.value; } },
      ...[0.5, 1, 2].map((v) => h('option', { value: v, selected: recorder.speed === v }, `${v}×`))),
    h('span', { style: { flex: 1 } }),
    btn('Openen…', openRecording),
    btn('Opslaan…', saveRecording, 'btn', n > 0 && mode !== 'recording')));
  const dur = r ? r.duration : 0;
  const slider = h('input', { type: 'range', class: 'rec-slider', min: 0, max: Math.max(1, Math.round(dur)), step: 10, value: Math.round(recorder.pos), disabled: !n || mode === 'recording', oninput: (e) => seek(+e.target.value) });
  el.append(h('div', { class: 'rec-time' }, h('b', { id: 'rec-pos' }, mode === 'recording' ? tm(dur) : tm(recorder.pos)), h('span', {}, ` / ${tm(dur)}`), slider));
  const status = {
    idle: n ? 'Klaar om af te spelen. Tijdens afspelen wordt de DMX van de Hog genegeerd.' : 'Druk op Opnemen en speel je show op de Hog. RigView bewaart alle DMX die binnenkomt.',
    recording: `Bezig met opnemen… ${n} wijzigingen in ${r?.tracks.size || 0} universe${r?.tracks.size === 1 ? '' : 's'}.`,
    playing: 'Speelt af. De DMX van de Hog wordt nu genegeerd.',
    paused: 'Gepauzeerd: dit beeld blijft staan. Stop = terug naar live DMX.',
  }[mode];
  el.append(h('div', { class: `hint rec-status ${mode}` }, status));
  if (r && n) el.append(h('div', { class: 'hint' }, `${r.name} · universes ${[...r.tracks.keys()].sort((a, b) => a - b).join(', ')} · ${n} frames`));
}

// ---------- venster Patch-check ----------
const ST = { ok: ['Krijgt data', 'ok'], none: ['Geen data', 'bad'], nouni: ['Universe komt niet binnen', 'bad'], unpatched: ['Niet gepatcht', 'warn'] };

function renderCheck(el) {
  clear(el); el.classList.add('pane');
  el.append(h('div', { class: 'rec-head' },
    check.running ? h('button', { class: 'btn', onclick: stopCheck }, '■ Stop') : h('button', { class: 'btn primary', onclick: startCheck }, '▶ Start patch-check'),
    check.running ? h('button', { class: 'btn', onclick: startCheck }, 'Opnieuw beginnen') : null,
    h('span', { class: 'hint', style: { marginLeft: '8px' } }, check.running ? 'Zet op de Hog alle lampen even aan (alles op full, of een chase door alle lampen).' : 'Vergelijkt binnenkomende DMX met de patch in RigView.')));
  if (!check.running && !check.since) return;
  const res = currentResult();
  el.append(h('div', { class: 'pc-sum' },
    h('span', { class: 'tag ok' }, `✓ ${res.ok} krijgen data`),
    res.none ? h('span', { class: 'tag bad' }, `✗ ${res.none} geen data`) : null,
    res.nouni ? h('span', { class: 'tag bad' }, `✗ ${res.nouni} universe ontbreekt`) : null,
    res.unpatched ? h('span', { class: 'tag warn' }, `${res.unpatched} niet gepatcht`) : null,
    res.orphans.length ? h('span', { class: 'tag warn' }, `${res.orphans.length}× data zonder lamp`) : null));
  if (res.strangeUnis.length) el.append(h('div', { class: 'hint pc-warn' }, `Er komt data binnen op universe ${res.strangeUnis.join(', ')}, maar daar staat in RigView niets op gepatcht. Kijk of de Art-Net-mapping op de Hog klopt (Art-Net 0/0 = universe 1).`));
  if (res.orphans.length) {
    el.append(h('div', { class: 'group-h' }, 'Data zonder lamp'));
    el.append(h('div', { class: 'pc-list' }, ...res.orphans.slice(0, 40).map((o) => h('div', { class: 'd-row' }, h('span', { class: 'tag warn' }, `${o.universe}.${o.from}${o.to > o.from ? `–${o.to}` : ''}`),
      h('span', {}, o.to > o.from ? `${o.to - o.from + 1} kanalen met data, geen lamp gepatcht` : 'kanaal met data, geen lamp gepatcht')))));
  }
  el.append(h('div', { class: 'group-h' }, 'Lampen'));
  const tbl = h('table', { class: 'tbl pc-tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nr'), h('th', {}, 'Lamp'), h('th', {}, 'Adres'), h('th', {}, 'Status'))));
  const body = h('tbody');
  res.rows.forEach((r) => body.append(h('tr', { class: 'click', onclick: () => { if (getObj(r.id)) { select([r.id]); ctx.viewport?.frameObjects?.([r.id]); } } },
    h('td', {}, String(r.fid ?? '')), h('td', {}, r.name), h('td', {}, r.universe && r.address ? `${r.universe}.${r.address}` : '—'),
    h('td', {}, h('span', { class: `tag ${ST[r.status][1]}` }, ST[r.status][0]), r.status === 'ok' && r.active < r.count ? h('span', { class: 'hint' }, ` ${r.active}/${r.count} kan.`) : null))));
  tbl.append(body);
  el.append(tbl);
}

export function initLivePanels() {
  initPatchCheck();
  registerPanel('rec', { title: () => 'Opname', badge: () => (recorder.mode === 'recording' ? h('span', { class: 'tab-badge bad' }, '●') : recorder.mode === 'playing' ? h('span', { class: 'tab-badge' }, '▶') : null), render: renderRec });
  registerPanel('pcheck', { title: () => 'Patch-check', badge: () => { if (!check.since) return null; const r = currentResult(); const bad = r.none + r.nouni; return bad ? h('span', { class: 'tab-badge bad' }, `${bad}`) : null; }, render: renderCheck });
  let last = 0;
  on('recorder', () => {
    // tijdens afspelen alleen de tijd bijwerken (niet het hele venster)
    const pos = document.getElementById('rec-pos');
    const now = performance.now();
    if (pos && (recorder.mode === 'playing' || recorder.mode === 'recording') && now - last < 1000) {
      pos.textContent = recorder.mode === 'recording' ? tm(recorder.rec.duration) : tm(recorder.pos);
      const sl = document.querySelector('.rec-slider'); if (sl && recorder.mode === 'playing' && document.activeElement !== sl) sl.value = Math.round(recorder.pos);
      return;
    }
    last = now;
    if (isPanelShown('rec')) renderPanel('rec');
  });
  on('patchcheck', () => { if (isPanelShown('pcheck')) renderPanel('pcheck'); });
}
