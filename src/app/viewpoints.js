// RigView – Kijkposities, kijken vanaf een stoel en zaalfoto als achtergrond.
//  • Kijkposities: camera-plekken bewaren in het ontwerp ("FOH", "Rij 12", "Balkon") en terugroepen.
//  • Vanaf een stoel: klik op een plek in de zaal → je kijkt op ooghoogte (zittend) naar het toneel.
//  • Zaalfoto: een foto van de zaal als achtergrond. Toneel, wanden en decor worden onzichtbaar maar
//    blijven 'in de weg' staan, zodat je je rig – met bundels – over de echte zaal ziet.
import * as THREE from 'three';
import { ctx } from './context.js';
import { state, on, emit, setDirty, commit } from '../core/store.js';
import { h, modal, toast, contextMenu, numInput } from '../ui/dom.js';
import { storeModels, modelBytes } from '../three/gdtfModels.js';

const VENUE_TYPES = new Set(['stage', 'floor', 'wall', 'box', 'seating']);
const EYE_SEATED = 1.15; // ooghoogte zittend boven de vloer/trede
const vp = () => ctx.viewport;
const list = () => (state.doc.viewpoints = state.doc.viewpoints || []);
const nid = () => `vp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

let active = null;      // actieve kijkpositie (object uit state.doc.viewpoints)
let photoTex = null;
let panel = null;

// ---------- camera ----------
function capture(name) {
  const v = vp();
  return { id: nid(), name, pos: v.persp.position.toArray().map((x) => +x.toFixed(3)), target: v.orbit.target.toArray().map((x) => +x.toFixed(3)), fov: Math.round(v.persp.fov * 10) / 10 };
}

function stageAim() {
  const st = state.doc.objects.find((o) => o.type === 'stage');
  if (!st) return new THREE.Vector3(0, 1.5, 0);
  return new THREE.Vector3(st.position[0], (st.position[1] || 0) + (st.height || 0) + 1.6, st.position[2]);
}

export function goTo(p) {
  const v = vp();
  if (v.mode !== 'persp') v.setView('persp');
  v.persp.position.fromArray(p.pos);
  v.orbit.target.fromArray(p.target);
  v.persp.fov = p.fov || 50;
  v.persp.updateProjectionMatrix();
  v.orbit.update();
  active = p;
  if (p.photo) showPhoto(p); else hidePhoto();
  emit('viewpoint', p);
}

export function saveCurrent() {
  let name = active && !active.photo ? '' : `Kijkpositie ${list().length + 1}`;
  const inp = h('input', { class: 'inp', value: name || `Kijkpositie ${list().length + 1}`, style: { width: '100%' } });
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); });
  const ok = () => {
    const p = capture(inp.value.trim() || `Kijkpositie ${list().length + 1}`);
    if (active?.photo) p.photo = active.photo;
    list().push(p); active = p;
    setDirty(true); commit('Kijkpositie bewaard');
    dlg.close();
    toast(`“${p.name}” bewaard`);
    emit('viewpoint', p);
  };
  const dlg = modal({ title: 'Kijkpositie bewaren', body: h('div', {}, h('p', { class: 'hint' }, 'Bijvoorbeeld “FOH”, “Rij 12 midden” of “Balkon links”.'), inp), actions: [{ label: 'Annuleren' }, { label: 'Bewaren', primary: true, onClick: () => { ok(); return false; } }] });
  setTimeout(() => { inp.focus(); inp.select(); }, 40);
}

// Volgende klik in 3D = plek van de stoel
export function pickSeat() {
  const v = vp();
  if (v.mode !== 'persp') v.setView('persp');
  const el = v.renderer.domElement;
  toast('Klik op een plek in de zaal (stoel of vloer). Esc = stoppen', 3500);
  el.style.cursor = 'crosshair';
  const stop = () => { el.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', esc, true); el.style.cursor = ''; };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); stop(); } };
  const down = (e) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    stop();
    const p = v._surfacePoint(e);
    if (!p) return toast('Daar is geen vloer of stoel');
    const aim = stageAim();
    const eye = new THREE.Vector3(p.x, p.y + EYE_SEATED, p.z);
    goTo({ id: null, name: 'Vanaf stoel', pos: eye.toArray(), target: aim.toArray(), fov: 55 });
    active = null;
    toast('Je kijkt nu vanaf die plek. Bewaar hem via Kijkpositie → Huidige positie bewaren.', 4000);
  };
  el.addEventListener('pointerdown', down, true);
  window.addEventListener('keydown', esc, true);
}

// ---------- zaalfoto ----------
async function loadImageFile() {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' } });
    i.addEventListener('change', async () => {
      const f = i.files?.[0];
      if (!f) return res(null);
      if (/^video\//.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name)) {
        // video: apart bewaren op de Mac (te groot voor het ontwerpbestand), afspelen als achtergrond
        if (f.size > 150e6) { toast('Video is groter dan 150 MB. Maak een korter fragment (10–30 s is genoeg).', 6000); return res(null); }
        const u8 = new Uint8Array(await f.arrayBuffer());
        const key = `video-${Date.now().toString(36)}-${f.size.toString(36)}.${(f.name.split('.').pop() || 'mp4').toLowerCase()}`;
        storeModels({ [key]: u8 });
        const vid = document.createElement('video');
        vid.src = URL.createObjectURL(f); vid.muted = true;
        vid.onloadedmetadata = () => { res({ video: key, mime: f.type || 'video/mp4', w: vid.videoWidth || 1920, h: vid.videoHeight || 1080 }); URL.revokeObjectURL(vid.src); };
        vid.onerror = () => { toast('Deze video kan RigView niet afspelen. Gebruik .mp4 (H.264) of .mov.', 6000); res(null); };
        return;
      }
      const img = new Image();
      img.onload = () => {
        // verkleinen tot max 1920 px en als JPEG bewaren (ontwerpbestand blijft klein)
        const sc = Math.min(1, 1920 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res({ data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => res(null);
      img.src = URL.createObjectURL(f);
    });
    document.body.append(i); i.click(); setTimeout(() => i.remove(), 60000);
  });
}

export async function addPhoto() {
  const img = await loadImageFile();
  if (!img) return;
  const v = vp();
  if (v.mode !== 'persp') v.setView('persp');
  const p = active && !active.photo ? active : capture(`Foto ${list().filter((x) => x.photo).length + 1}`);
  p.photo = img.video ? { video: img.video, mime: img.mime, w: img.w, h: img.h, model: 0.35 } : { data: img.data, w: img.w, h: img.h, model: 0.35 };
  if (!list().includes(p)) list().push(p);
  setDirty(true); commit('Zaalfoto');
  goTo(p);
  toast('Draai en schuif nu tot het toneel over de foto valt; stel de lens in bij “Foto uitlijnen”.', 5000);
}

function fitBackground() {
  if (!photoTex || !active?.photo) return;
  const v = vp();
  const vw = v.container.clientWidth || 1, vh = v.container.clientHeight || 1;
  const a = (vw / vh) / (active.photo.w / active.photo.h);
  photoTex.matrixAutoUpdate = true;
  if (a > 1) { photoTex.repeat.set(1, 1 / a); photoTex.offset.set(0, (1 - 1 / a) / 2); }
  else { photoTex.repeat.set(a, 1); photoTex.offset.set((1 - a) / 2, 0); }
}

const occluder = new THREE.MeshBasicMaterial({ colorWrite: false });
const ghost = new THREE.MeshBasicMaterial({ color: 0x40c0ff, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false });

function applyVenueLook() {
  const v = vp();
  const on = !!active?.photo;
  for (const view of v.views.values()) {
    if (!VENUE_TYPES.has(view.obj.type)) continue;
    view.root.traverse((m) => {
      if (!m.isMesh || m.userData.isBeam) return;
      if (on) {
        if (!m.userData.origMat) m.userData.origMat = m.material;
        // toneel/wanden/decor als lijnen om uit te lijnen; vloer en stoelen alleen onzichtbaar
        const asLines = (active.photo.model || 0) > 0.02 && !['seating', 'floor'].includes(view.obj.type);
        m.material = asLines ? ghost : occluder;
      } else if (m.userData.origMat) { m.material = m.userData.origMat; delete m.userData.origMat; }
    });
  }
  ghost.opacity = Math.max(0.05, active?.photo?.model || 0.35);
  if (v.grid) v.grid.visible = !on && state.doc.settings.floorGrid !== false;
}

function showPhoto(p) {
  const v = vp();
  const srcKey = p.photo.video || p.photo.data;
  if (photoTex?.userData?.src !== srcKey) {
    photoTex?.dispose();
    photoTex?.userData?.video?.pause?.();
    if (p.photo.video) {
      const bytes = modelBytes(p.photo.video);
      if (!bytes) { toast('De video van deze kijkpositie staat niet op deze Mac.', 5000); return; }
      const vid = document.createElement('video');
      vid.src = URL.createObjectURL(new Blob([bytes], { type: p.photo.mime || 'video/mp4' }));
      vid.muted = true; vid.loop = true; vid.playsInline = true;
      vid.play().catch(() => {});
      photoTex = new THREE.VideoTexture(vid);
      photoTex.userData.video = vid;
    } else {
      photoTex = new THREE.TextureLoader().load(p.photo.data, () => fitBackground());
    }
    photoTex.colorSpace = THREE.SRGBColorSpace;
    photoTex.userData.src = srcKey;
  }
  photoTex.userData.video?.play?.().catch(() => {});
  v.scene.background = photoTex;
  fitBackground();
  applyVenueLook();
  showPanel();
}

export function hidePhoto() {
  const v = vp();
  const was = !!active?.photo;
  if (active?.photo) active = null;
  photoTex?.userData?.video?.pause?.();
  if (panel) { panel.remove(); panel = null; }
  applyVenueLook();
  if (was) { v._modeApplied = false; v.applyViewMode(); }
}

function showPanel() {
  if (panel) panel.remove();
  const p = active;
  const fov = numInput({ value: Math.round(vp().persp.fov), decimals: 0, step: 1, min: 15, max: 100, onChange: (x) => { vp().persp.fov = x; vp().persp.updateProjectionMatrix(); } });
  const model = h('input', { type: 'range', min: 0, max: 0.8, step: 0.05, value: p.photo.model ?? 0.35 });
  model.addEventListener('input', () => { p.photo.model = +model.value; applyVenueLook(); });
  panel = h('div', { class: 'photo-panel' },
    h('b', {}, 'Foto uitlijnen'),
    h('div', { class: 'hint' }, 'Draai (links slepen), schuif (rechts slepen) en zoom tot het toneel van het model over de foto valt. Dan Bewaren.'),
    h('label', {}, 'Lens / kijkhoek (°)', fov),
    h('label', {}, 'Model als lijnen', model),
    h('div', { class: 'btns' },
      h('button', { class: 'btn sm primary', onclick: () => { Object.assign(p, capture(p.name), { id: p.id || nid(), name: p.name, photo: p.photo }); if (!list().includes(p)) list().push(p); setDirty(true); commit('Foto uitgelijnd'); toast('Uitlijning bewaard'); } }, 'Bewaren'),
      h('button', { class: 'btn sm', onclick: () => { p.photo.model = 0; model.value = 0; applyVenueLook(); } }, 'Model verbergen'),
      h('button', { class: 'btn sm', onclick: hidePhoto }, 'Foto uit')));
  panel.addEventListener('keydown', (e) => e.stopPropagation());
  vp().container.append(panel);
}

// ---------- menu in de knoppenbalk ----------
export function viewpointMenu(x, y) {
  const vps = list();
  contextMenu(x, y, [
    ...vps.map((p) => ({ label: `${p.photo ? '📷 ' : ''}${p.name}`, checked: active === p, items: [
      { label: 'Ga erheen', onClick: () => goTo(p) },
      { label: 'Huidige camera hier opslaan', onClick: () => { Object.assign(p, capture(p.name), { id: p.id, name: p.name, photo: p.photo }); setDirty(true); commit('Kijkpositie bijgewerkt'); } },
      { label: 'Hernoemen…', onClick: () => rename(p) },
      { label: 'Verwijderen', danger: true, onClick: () => { state.doc.viewpoints = vps.filter((x) => x !== p); if (active === p) hidePhoto(); setDirty(true); commit('Kijkpositie verwijderd'); } },
    ] })),
    vps.length ? '-' : null,
    { label: 'Huidige positie bewaren…', onClick: saveCurrent },
    { label: 'Kijken vanaf een stoel…', onClick: pickSeat },
    '-',
    { label: 'Zaalfoto of -video als achtergrond…', onClick: addPhoto },
    active?.photo ? { label: 'Foto uitzetten', onClick: hidePhoto } : null,
    '-',
    { label: 'Zaal bouwen…', onClick: () => import('./actions/venue.js').then((m) => m.venueDialog()) },
  ].filter(Boolean), { title: 'Kijkpositie' });
}

function rename(p) {
  const inp = h('input', { class: 'inp', value: p.name, style: { width: '100%' } });
  inp.addEventListener('keydown', (e) => e.stopPropagation());
  modal({ title: 'Kijkpositie hernoemen', body: inp, actions: [{ label: 'Annuleren' }, { label: 'OK', primary: true, onClick: () => { p.name = inp.value.trim() || p.name; setDirty(true); commit('Hernoemd'); } }] });
  setTimeout(() => inp.select(), 40);
}

export function initViewpoints() {
  on('doc', ({ reason } = {}) => {
    if (reason === 'load') { active = null; if (panel) { panel.remove(); panel = null; } photoTex = null; return; }
    if (active?.photo) setTimeout(applyVenueLook, 0); // nieuwe/gewijzigde objecten ook onzichtbaar maken
  });
  on('view', (m) => { if (m !== 'persp' && active?.photo) hidePhoto(); });
  on('view-mode', () => { if (active?.photo) { vp().scene.background = photoTex; applyVenueLook(); } });
  window.addEventListener('resize', () => setTimeout(fitBackground, 50));
  new ResizeObserver(() => fitBackground()).observe(vp().container);
}
