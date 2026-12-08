// RigView – GDTF Share-account: altijd op één vaste plek (knop rechtsboven), met een eigen
// inlogvenster. Ingelogd = de hele GDTF Share-bibliotheek in de Bibliotheek + echte 3D-modellen.
import { h, modal, toast, contextMenu } from './dom.js';
import { on, emit } from '../core/store.js';
import * as src from '../io/sources.js';
import { loadGsIndex, gsIndexState } from '../core/gdtfShareIndex.js';

let status = { saved: false, user: '', checked: false };

export const accountStatus = () => status;

export async function refreshAccount() {
  if (!src.hasGdtfShare()) { status = { saved: false, user: '', checked: true, unavailable: true }; emit('account'); return status; }
  try { const st = await src.gsStatus(); status = { saved: !!st.saved, user: st.user || '', checked: true }; } catch (e) { status = { saved: false, user: '', checked: true }; }
  emit('account');
  return status;
}

export function openLogin() {
  if (!src.hasGdtfShare()) return toast('Inloggen bij GDTF Share kan alleen in de Mac-app');
  const u = h('input', { class: 'inp', placeholder: 'Gebruikersnaam of e-mail', value: status.user || '', autocomplete: 'username' });
  const p = h('input', { class: 'inp', type: 'password', placeholder: 'Wachtwoord', autocomplete: 'current-password' });
  const msg = h('div', { class: 'hint' }, 'Je wachtwoord wordt versleuteld op deze Mac bewaard, zodat je maar één keer hoeft in te loggen.');
  [u, p].forEach((i) => i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); }));
  let busy = false;
  const go = async () => {
    if (busy) return;
    if (!u.value.trim() || !p.value) { msg.textContent = 'Vul je gebruikersnaam en wachtwoord in.'; msg.style.color = 'var(--bad)'; return; }
    busy = true; msg.textContent = 'Inloggen…'; msg.style.color = '';
    try {
      await src.gsLogin(u.value.trim(), p.value, true);
      await refreshAccount();
      dlg.close();
      toast('Ingelogd bij GDTF Share — de hele lijst wordt geladen');
      loadGsIndex(true).then(() => emit('library'));
    } catch (e) { msg.textContent = e.message || 'Inloggen mislukt'; msg.style.color = 'var(--bad)'; } finally { busy = false; }
  };
  const dlg = modal({
    title: 'Inloggen bij GDTF Share',
    body: h('div', { class: 'login-form' },
      h('p', { class: 'hint' }, 'Met een (gratis) GDTF Share-account staan alle fixtures van GDTF Share in je Bibliotheek, en krijgen lampen het echte 3D-model van de fabrikant.'),
      h('label', {}, 'Gebruikersnaam'), u,
      h('label', {}, 'Wachtwoord'), p,
      msg,
      h('p', { class: 'hint' }, 'Nog geen account? Maak er gratis een aan op gdtf-share.com.')),
    actions: [{ label: 'Annuleren' }, { label: 'Inloggen', primary: true, onClick: () => { go(); return false; } }],
  });
  setTimeout(() => (u.value ? p : u).focus(), 50);
}

export async function logout() {
  try { await src.gsLogout(); } catch (e) {}
  await refreshAccount();
  toast('Uitgelogd bij GDTF Share');
}

export function accountMenu(x, y) {
  const st = gsIndexState();
  if (status.unavailable) return toast('GDTF Share werkt alleen in de Mac-app');
  if (!status.saved) return openLogin();
  contextMenu(x, y, [
    { label: `Ingelogd als ${status.user}`, disabled: true },
    { label: st.state === 'ready' ? `${st.count.toLocaleString('nl-NL')} fixtures in de lijst` : st.state === 'loading' ? 'Lijst laden…' : 'Lijst nog niet geladen', disabled: true },
    '-',
    { label: 'Lijst opnieuw ophalen', onClick: () => loadGsIndex(true).then(() => { emit('library'); toast('GDTF Share-lijst bijgewerkt'); }) },
    { label: 'Echte 3D-modellen ophalen (alle lampen)', onClick: () => import('../app/actions/realModels.js').then((m) => m.fetchAllRealModels()) },
    { label: 'Fixture zoeken in GDTF Share…', onClick: () => window.__rvActions?.fixtureBrowser('gdtf') },
    '-',
    { label: 'Ander account…', onClick: openLogin },
    { label: 'Uitloggen', danger: true, onClick: logout },
  ], { title: 'GDTF Share' });
}

// knop voor de bovenbalk
export function accountButton() {
  const txt = h('span', { class: 'txt' });
  const b = h('button', { class: 'pill acct', title: 'GDTF Share-account', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); accountMenu(r.left, r.bottom + 4); } },
    h('span', { class: 'dot' }), txt);
  const draw = () => {
    b.classList.remove('live', 'idle', 'off');
    if (status.unavailable) { b.style.display = 'none'; return; }
    b.style.display = '';
    const st = gsIndexState();
    if (!status.checked) { b.classList.add('off'); txt.textContent = 'GDTF Share…'; return; }
    if (!status.saved) { b.classList.add('idle'); txt.textContent = 'GDTF inloggen'; b.title = 'Inloggen bij GDTF Share'; return; }
    b.classList.add('live');
    txt.textContent = st.state === 'loading' ? 'GDTF laden…' : 'GDTF ✓';
    b.title = `GDTF Share: ingelogd als ${status.user} — klik voor opties`;
  };
  on('account', draw); on('library', draw);
  draw();
  refreshAccount();
  return b;
}
