// RigView – Electron hoofdproces
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { DmxReceiver } = require('./dmx.cjs');
const folders = require('./folders.cjs');
const updater = require('./updater.cjs');
const sources = require('./fixtureSources.cjs');
const netprofile = require('./netprofile.cjs');

let win = null;
let receiver = null;
const pending = new Map(); // key -> frame (laatste per universe)

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 980, minWidth: 1100, minHeight: 700,
    show: false, // eerst het kleine beginvenster; het grote venster komt na de keuze
    backgroundColor: '#0b0d11',
    title: 'RigView',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: true,
    },
  });

  if (process.env.RIGVIEW_DEV) win.loadURL('http://localhost:5199');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // nooit wegnavigeren (bijv. als er een bestand op het venster valt)
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', (e) => {
    if (win.__forceClose) return;
    e.preventDefault();
    if (!win.isVisible()) showMain(); // vraag (opslaan/stoppen) moet zichtbaar zijn
    if (startWin && !startWin.isDestroyed()) { startWin.__chosen = true; startWin.close(); }
    win.webContents.send('app:request-close');
  });
  win.on('closed', () => { win = null; });
}

// ---------- Beginvenster (klein, eigen venster) ----------
let startWin = null, rendererReady = false, pendingChoice = null;
function showMain() { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } }
function createStartWindow() {
  if (startWin && !startWin.isDestroyed()) { startWin.show(); startWin.focus(); return; }
  startWin = new BrowserWindow({
    width: 880, height: 500, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    backgroundColor: '#14171d', title: 'RigView', show: false, center: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 18 },
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  if (process.env.RIGVIEW_DEV) startWin.loadURL('http://localhost:5199/start.html');
  else startWin.loadFile(path.join(__dirname, '..', 'dist', 'start.html'));
  startWin.webContents.on('will-navigate', (e) => e.preventDefault());
  startWin.once('ready-to-show', () => startWin && startWin.show());
  startWin.on('closed', () => {
    const chosen = startWin && startWin.__chosen; startWin = null;
    if (!chosen) showMain(); // venster dicht zonder keuze = verder waar je was
  });
}
ipcMain.handle('start:info', () => {
  let name = null;
  try { name = JSON.parse(fs.readFileSync(autoFile(), 'utf8')).name || null; } catch (e) { /* geen sessie */ }
  return { version: app.getVersion(), name: (win && win.__docName) || name, path: win && win.__docPath, mainOpen: !!(win && win.isVisible()) };
});
ipcMain.handle('start:choose', (_e, choice) => {
  if (rendererReady && win) win.webContents.send('start:choice', choice); else pendingChoice = choice;
  showMain();
  if (startWin && !startWin.isDestroyed()) { startWin.__chosen = true; startWin.close(); }
  return true;
});
ipcMain.handle('start:ready', () => { rendererReady = true; const c = pendingChoice; pendingChoice = null; return c; });
ipcMain.on('start:open', () => createStartWindow());
ipcMain.on('doc:info', (_e, info) => { if (win) { win.__docName = info && info.name; win.__docPath = info && info.path; } });

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// Op de Mac geldt registerAccelerator:false niet: een losse toets in het menu wordt daar tóch een menutoets
// en gaat dan dubbel af (RigView zelf + menu). Daarom op de Mac zulke toetsen alleen in de naam tonen.
function macKeysInLabel(items) {
  if (process.platform !== 'darwin' || !Array.isArray(items)) return items;
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    if (Array.isArray(it.submenu)) macKeysInLabel(it.submenu);
    if (it.accelerator && it.registerAccelerator === false) {
      const k = { Backspace: '⌫', Escape: 'Esc', Tab: '⇥' }[it.accelerator] || it.accelerator;
      it.label = `${it.label}   (${k})`;
      delete it.accelerator; delete it.registerAccelerator;
    }
  }
  return items;
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const cmd = (c) => () => send('menu', c);
  const template = [
    ...(isMac ? [{ label: 'RigView', submenu: [
      { role: 'about', label: 'Over RigView' }, { type: 'separator' },
      { label: 'Instellingen…', accelerator: 'Cmd+,', click: cmd('settings') },
      { label: 'GDTF Share-account…', click: cmd('account') }, { type: 'separator' },
      { role: 'hide', label: 'Verberg RigView' }, { role: 'hideOthers', label: 'Verberg andere' }, { type: 'separator' },
      { role: 'quit', label: 'Stop RigView' }] }] : []),
    { label: 'Bestand', submenu: [
      ...(isMac ? [] : [{ label: 'Instellingen…', accelerator: 'Ctrl+,', click: cmd('settings') }, { type: 'separator' }]),
      { label: 'Beginscherm (kies je show)…', accelerator: 'Shift+CmdOrCtrl+O', click: cmd('start') },
      { label: 'Nieuw', accelerator: 'CmdOrCtrl+N', click: cmd('new') },
      { label: 'Openen…', accelerator: 'CmdOrCtrl+O', click: cmd('open') },
      { type: 'separator' },
      { label: 'Opslaan', accelerator: 'CmdOrCtrl+S', click: cmd('save') },
      { label: 'Opslaan als…', accelerator: 'Shift+CmdOrCtrl+S', click: cmd('saveAs') },
      { label: 'Back-ups openen…', click: () => { fs.mkdirSync(BACKUP_DIR, { recursive: true }); shell.openPath(BACKUP_DIR); } },
      { type: 'separator' },
      { label: 'Patch naar Hog 4…', click: cmd('hogPatch') },
      { label: 'Patchlijst exporteren (CSV)…', click: cmd('exportPatch') },
      { label: 'Bouwschema afdrukken (PDF, A4)…', accelerator: 'CmdOrCtrl+P', click: cmd('printPlan') },
      { label: 'Maten afdrukken (PDF, A4)…', click: cmd('printMaten') },
      { label: 'Screenshot opslaan…', accelerator: 'Shift+CmdOrCtrl+P', click: cmd('screenshot') },
      { type: 'separator' },
      isMac ? { role: 'close', label: 'Venster sluiten' } : { role: 'quit', label: 'Afsluiten' },
    ] },
    { label: 'Wijzig', submenu: [
      { label: 'Ongedaan maken', accelerator: 'CmdOrCtrl+Z', click: cmd('undo') },
      { label: 'Opnieuw', accelerator: 'Shift+CmdOrCtrl+Z', click: cmd('redo') },
      { type: 'separator' },
      { label: 'Knippen', accelerator: 'CmdOrCtrl+X', click: cmd('cut') }, { label: 'Kopiëren', accelerator: 'CmdOrCtrl+C', click: cmd('copy') }, { label: 'Plakken', accelerator: 'CmdOrCtrl+V', click: cmd('paste') },
      { label: 'Dupliceren', accelerator: 'CmdOrCtrl+D', click: cmd('duplicate') },
      { label: 'Alles selecteren', accelerator: 'CmdOrCtrl+A', click: cmd('selectAll') },
      { label: 'Alle lampen van dit type selecteren', accelerator: 'Shift+CmdOrCtrl+A', click: cmd('selectSameType') },
      { label: 'Type wijzigen…', click: cmd('changeType') },
      { label: 'Fixturetype bewerken (kanalen)…', click: cmd('editType') },
      { type: 'separator' },
      { label: 'Verwijderen', accelerator: 'Backspace', registerAccelerator: false, click: cmd('delete') },
      { label: 'Zoek fixture…', accelerator: 'CmdOrCtrl+F', click: cmd('findFixture') },
    ] },
    { label: 'Beeld', submenu: [
      { label: 'Perspectief', accelerator: '1', registerAccelerator: false, click: cmd('view:persp') },
      { label: 'Bovenaanzicht (plot)', accelerator: '2', registerAccelerator: false, click: cmd('view:top') },
      { label: 'Vooraanzicht', accelerator: '3', registerAccelerator: false, click: cmd('view:front') },
      { label: 'Zijaanzicht', accelerator: '4', registerAccelerator: false, click: cmd('view:side') },
      { type: 'separator' },
      { label: 'Stage / Bouwen wisselen', click: cmd('toggleMode') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: 'Volledig scherm' },
      { role: 'toggleDevTools', label: 'Ontwikkelaarstools' },
      { role: 'reload', label: 'Herladen' },
    ] },
    { label: 'Venster', submenu: [
      { label: 'Bibliotheek', accelerator: 'B', registerAccelerator: false, click: cmd('panel:lib') },
      { label: 'Ontwerp (objectenlijst)', accelerator: 'O', registerAccelerator: false, click: cmd('panel:scene') },
      { label: 'Eigenschappen', accelerator: 'I', registerAccelerator: false, click: cmd('panel:props') },
      { label: 'Patch', accelerator: 'P', registerAccelerator: false, click: cmd('panel:patch') },
      { label: 'Universes', accelerator: 'U', registerAccelerator: false, click: cmd('panel:universe') },
      { label: 'Programmer', click: cmd('panel:prog') },
      { label: 'DMX-monitor', click: cmd('panel:dmx') },
      { label: 'Netwerk', click: cmd('panel:net') },
      { type: 'separator' },
      { label: 'Indeling: standaard', click: cmd('preset:standaard') },
      { label: 'Indeling: bouwen (3D + plot)', click: cmd('preset:bouwen') },
      { label: 'Indeling: patchen', click: cmd('preset:patchen') },
      { label: 'Indeling: show / programmeren', click: cmd('preset:programmeren') },
      { label: 'Indeling: alleen 3D', click: cmd('preset:alleen3d') },
      { type: 'separator' },
      { role: 'minimize', label: 'Minimaliseren' },
    ] },
    { label: 'Help', submenu: [
      { label: 'Zoek een functie…', accelerator: 'CmdOrCtrl+K', click: cmd('palette') },
      { label: 'Handleiding', click: cmd('help') },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(macKeysInLabel(template)));
}

// Menu's uit RigView zelf (zelfde lijst als ⌘K) in de Mac-menubalk
ipcMain.on('menu:set', (_e, tpl) => {
  try {
    const isMac = process.platform === 'darwin';
    const conv = (it) => {
      if (it.type === 'separator') return { type: 'separator' };
      const o = { label: it.label };
      if (it.submenu) { o.submenu = it.submenu.map(conv); return o; }
      if (it.accelerator) o.accelerator = it.accelerator;
      if (it.registerAccelerator === false) o.registerAccelerator = false;
      if (it.enabled === false) o.enabled = false;
      if (it.type === 'checkbox') { o.type = 'checkbox'; o.checked = !!it.checked; }
      o.click = () => send('menu', 'run:' + it.id);
      return o;
    };
    const menus = (Array.isArray(tpl) ? tpl : []).map((m) => {
      const sub = m.items.map(conv);
      if (m.label === 'Beeld') sub.push({ type: 'separator' }, { role: 'togglefullscreen', label: 'Volledig scherm' }, { role: 'toggleDevTools', label: 'Ontwikkelaarstools' });
      if (m.label === 'Vensters') sub.push({ type: 'separator' }, { role: 'minimize', label: 'Minimaliseren' }, { role: 'zoom', label: 'Zoomen' });
      const o = { label: m.label, submenu: sub };
      if (m.label === 'Vensters') o.role = 'windowMenu';
      if (m.label === 'Help') o.role = 'help';
      return o;
    });
    const appMenu = isMac ? [{ label: 'RigView', submenu: [
      { role: 'about', label: 'Over RigView' }, { type: 'separator' },
      { label: 'Instellingen…', accelerator: 'Cmd+,', click: () => send('menu', 'settings') },
      { label: 'GDTF Share-account…', click: () => send('menu', 'account') }, { type: 'separator' },
      { role: 'services', label: 'Voorzieningen' }, { type: 'separator' },
      { role: 'hide', label: 'Verberg RigView' }, { role: 'hideOthers', label: 'Verberg andere' }, { role: 'unhide', label: 'Toon alles' }, { type: 'separator' },
      { role: 'quit', label: 'Stop RigView' }] }] : [];
    Menu.setApplicationMenu(Menu.buildFromTemplate(macKeysInLabel([...appMenu, ...menus])));
  } catch (err) { console.error('menu', err); }
});

app.whenReady().then(() => {
  folders.migrate(); // eenmalig: oude losse mappen naar ~/Documents/rigview
  // Ligt er al een nieuwere versie klaar? Dan eerst die installeren (duurt een paar seconden).
  if (app.isPackaged) {
    try { const u = updater.findUpdate(); if (u) { updater.install(u); return; } } catch (e) { console.error('update mislukt', e); }
  }
  if (app.isPackaged) updater.prune();
  buildMenu();
  createWindow();
  createStartWindow();

  // Tijdens gebruik elke 30 s kijken of Claude een update heeft neergezet
  setInterval(() => {
    if (!app.isPackaged) return;
    try { const u = updater.findUpdate(); if (u) send('update:available', { version: u.version }); } catch (e) {}
  }, 30000);

  receiver = new DmxReceiver(
    (frame) => pending.set(`${frame.proto}:${frame.universe}`, frame),
    (status) => send('dmx:status', status),
  );
  receiver.prefer = () => { const n = netp.status(); return n.ok && n.profile.mode === 'manual' ? n.profile.ip : ''; };
  receiver.configure({ artnet: true, sacn: false });
  startNet();

  // Doorsturen naar renderer op max ~60 Hz
  setInterval(() => {
    if (!pending.size) return;
    const frames = [...pending.values()];
    pending.clear();
    send('dmx:frames', frames);
  }, 33); // max ~30 Hz naar het venster

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); else if (win && !win.isVisible() && !startWin) showMain(); });
});

app.on('window-all-closed', () => {
  receiver && receiver.dispose();
  app.quit();
});

// ---------- netwerk per programma: RigView zet de netwerkkabel bij het openen op zijn eigen adres en houdt het zo ----------
// ShowCue doet hetzelfde met zijn eigen adres; wie het laatst geopend is, heeft het netwerk (zie netprofile.cjs).
const netp = netprofile.create({
  app: 'rigview',
  onEvent: (kind, text) => { console.log('Netwerk:', text); send('net:event', { kind, text }); },
  onChange: () => { if (receiver) receiver.configure({}); }, // Art-Net/sACN opnieuw openen op het nieuwe adres
});
const netOn = () => app.isPackaged || !!process.env.NETPROFILE_BIN; // tijdens ontwikkelen het netwerk met rust laten
let netKept = false; // Floris koos: ShowCue houdt het netwerk
async function netOpen() {
  if (netp.status().supported && netp.status().profile.on && await netp.otherOwner() && await netp.otherBusy()) {
    const r = await dialog.showMessageBox({ type: 'warning', buttons: ['ShowCue laten staan', 'Toch naar RigView'], defaultId: 0, cancelId: 0,
      message: 'ShowCue is nu verbonden met de tafel', detail: 'Als RigView het netwerk overneemt, verliest ShowCue de verbinding met de Hog. Niet doen tijdens een show.' });
    if (r.response !== 1) { netKept = true; return netp.tick(); }
  }
  netKept = false;
  return netp.tick({ open: true });
}
async function startNet() {
  if (!netOn()) return;
  try { await netOpen(); } catch (e) { console.error('netwerk', e); }
  setInterval(() => netp.tick(), 2000); // elke 2 s: heeft de Mac iets veranderd? Dan meteen terug
}
const netStatus = () => ({ ...netp.status(), supported: netOn() && netp.status().supported, kept: netKept });
ipcMain.handle('net:status', () => netStatus());
ipcMain.handle('net:apply', async () => { if (netOn()) await netOpen(); return netStatus(); });
ipcMain.handle('net:save', async (_e, patch) => {
  const error = netp.save(patch); if (error) return { ...netStatus(), error };
  if (netOn()) await netp.tick(); return netStatus();
});
ipcMain.handle('net:restore', async () => { if (netOn()) await netp.restore(); return netStatus(); });

// ---------- IPC ----------
ipcMain.handle('dmx:configure', (_e, cfg) => { receiver.configure(cfg); return true; });
ipcMain.handle('dmx:sacnUniverses', (_e, list) => { receiver.setSacnUniverses(list); return true; });
ipcMain.handle('dmx:interfaces', () => receiver.interfaces());

// ---------- recente shows (voor het beginscherm) ----------
const recentFile = () => path.join(app.getPath('userData'), 'recente-shows.json');
function readRecent() { try { return [...new Set(JSON.parse(fs.readFileSync(recentFile(), 'utf8')).filter((p) => typeof p === 'string').map(folders.resolveShow))]; } catch (e) { return []; } }
function addRecent(p) {
  const l = [p, ...readRecent().filter((x) => x !== p)].slice(0, 15);
  try { fs.writeFileSync(recentFile(), JSON.stringify(l)); } catch (e) { /* negeren */ }
  try { app.addRecentDocument(p); } catch (e) { /* negeren */ }
}
// shows uit de map Shows (en wat nog los in Documenten / Bureaublad staat)
const looseShows = () => folders.listShows();
function showInfo(p, recent) {
  let st = null; try { st = fs.statSync(p); } catch (e) { /* weg */ }
  return { path: p, name: path.basename(p).replace(/\.(rigview|json)$/i, ''), folder: path.dirname(p).replace(require('os').homedir(), '~'), mtime: st ? st.mtimeMs : null, exists: !!st, recent };
}
ipcMain.handle('shows:list', () => {
  const rec = readRecent();
  const list = rec.map((p) => showInfo(p, true));
  for (const p of looseShows()) if (!rec.includes(p)) list.push(showInfo(p, false));
  return list.filter((x) => x.exists || x.recent);
});
ipcMain.handle('shows:open', (_e, p) => {
  // alleen shows uit de lijst hierboven openen
  if (!readRecent().includes(p) && !looseShows().includes(p)) return null;
  try { const text = fs.readFileSync(p, 'utf8'); addRecent(p); return { path: p, text }; } catch (e) { return null; }
});
ipcMain.handle('shows:forget', (_e, p) => { try { fs.writeFileSync(recentFile(), JSON.stringify(readRecent().filter((x) => x !== p))); } catch (e) { /* negeren */ } return true; });

ipcMain.handle('file:open', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Ontwerp openen',
    defaultPath: folders.ensure(folders.shows),
    filters: [{ name: 'RigView ontwerp', extensions: ['rigview', 'json'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  addRecent(p);
  return { path: p, text: fs.readFileSync(p, 'utf8') };
});

ipcMain.handle('file:import', async (_e, opts) => {
  const r = await dialog.showOpenDialog(win, {
    title: opts?.title || 'Importeren',
    filters: opts?.filters || [{ name: 'Alle bestanden', extensions: ['*'] }],
    properties: opts?.multi ? ['openFile', 'multiSelections'] : ['openFile'],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const read = (p) => { const buf = fs.readFileSync(p); return { path: p, name: path.basename(p), data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }; };
  return opts?.multi ? r.filePaths.map(read) : read(r.filePaths[0]);
});

ipcMain.handle('file:save', async (_e, { path: p, text, saveAs, defaultName }) => {
  let target = folders.resolveShow(p);
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Ontwerp opslaan',
      defaultPath: folders.suggest(target ? path.dirname(target) : folders.shows, defaultName || 'Ontwerp.rigview'),
      filters: [{ name: 'RigView ontwerp', extensions: ['rigview'] }],
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, text, 'utf8');
  addRecent(target);
  backup(text, path.basename(target, '.rigview'));
  return { path: target };
});

ipcMain.handle('file:export', async (_e, { defaultName, data, filters, encoding }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: folders.suggest(folders.exports, defaultName), filters });
  if (r.canceled || !r.filePath) return null;
  if (encoding === 'base64') fs.writeFileSync(r.filePath, Buffer.from(data, 'base64'));
  else fs.writeFileSync(r.filePath, data, 'utf8');
  return { path: r.filePath };
});

// Bouwschema: HTML → PDF (A4) via een onzichtbaar venster, daarna opslaan en openen
ipcMain.handle('print:pdf', async (_e, { html, defaultName }) => {
  const tmp = path.join(app.getPath('temp'), `rigview-print-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const pw = new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { offscreen: false, javascript: false } });
  try {
    await pw.loadFile(tmp);
    const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
    const r = await dialog.showSaveDialog(win, { defaultPath: folders.suggest(folders.plots, defaultName), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, pdf);
    shell.openPath(r.filePath);
    return { path: r.filePath };
  } finally {
    pw.destroy();
    fs.rmSync(tmp, { force: true });
  }
});

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('backups:open', () => { fs.mkdirSync(BACKUP_DIR, { recursive: true }); return shell.openPath(BACKUP_DIR); });
// Mijn bibliotheek als bestand (kan groot worden door gobo-afbeeldingen; localStorage is te klein)
const libFile = () => path.join(app.getPath('userData'), 'mijn-bibliotheek.json');
const autoFile = () => path.join(app.getPath('userData'), 'laatste-sessie.rigview');
ipcMain.on('auto:load', (e) => { try { e.returnValue = fs.readFileSync(autoFile(), 'utf8'); } catch (err) { e.returnValue = null; } });
ipcMain.on('auto:save', (_e, text) => {
  try { fs.writeFileSync(autoFile() + '.tmp', text); fs.renameSync(autoFile() + '.tmp', autoFile()); } catch (err) { console.error(err); }
  // elke 10 minuten (als er iets veranderd is) ook een back-up
  if (Date.now() - lastAutoBackup > 10 * 60 * 1000 && text !== lastBackupText) {
    lastAutoBackup = Date.now();
    let name = 'Ontwerp'; try { name = JSON.parse(text).name || name; } catch (e) {}
    backup(text, name);
  }
});

// Back-ups: ~/Documents/rigview/Back-ups/<naam>/<datum tijd>.rigview, per ontwerp de laatste 40
const BACKUP_DIR = folders.backups;
let lastAutoBackup = 0, lastBackupText = '';
function backup(text, name) {
  try {
    const safe = String(name || 'Ontwerp').replace(/[^\w\- ]+/g, '').trim() || 'Ontwerp';
    const dir = path.join(BACKUP_DIR, safe);
    fs.mkdirSync(dir, { recursive: true });
    const d = new Date(); const p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}.${p2(d.getMinutes())}.${p2(d.getSeconds())}`;
    fs.writeFileSync(path.join(dir, `${safe} ${stamp}.rigview`), text, 'utf8');
    lastBackupText = text;
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.rigview')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 40))) fs.rmSync(path.join(dir, f), { force: true });
  } catch (err) { console.error('back-up mislukt', err); }
}
// 3D-modellen van fabrikanten (uit GDTF) apart bewaren
const modelDir = () => { const d = path.join(app.getPath('userData'), 'modellen'); fs.mkdirSync(d, { recursive: true }); return d; };
const modelPath = (key) => path.join(modelDir(), String(key).replace(/[^\w.-]+/g, '_'));
ipcMain.on('model:load', (e, key) => { try { e.returnValue = fs.readFileSync(modelPath(key)).toString('base64'); } catch (err) { e.returnValue = null; } });
ipcMain.on('model:save', (_e, key, b64) => { try { fs.writeFileSync(modelPath(key), Buffer.from(b64, 'base64')); } catch (err) { console.error(err); } });
ipcMain.on('lib:load', (e) => { try { e.returnValue = fs.readFileSync(libFile(), 'utf8'); } catch (err) { e.returnValue = null; } });
ipcMain.on('lib:save', (_e, text) => { try { fs.writeFileSync(libFile() + '.tmp', text); fs.renameSync(libFile() + '.tmp', libFile()); } catch (err) { console.error(err); } });
// online fixturebronnen; fouten als tekst teruggeven zodat het venster ze kan tonen
const wrap = (fn) => async (_e, ...a) => { try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; } };
ipcMain.handle('src:oflIndex', wrap((force) => sources.oflIndex(force)));
ipcMain.handle('src:oflFixture', wrap((p) => sources.oflFixture(p)));
ipcMain.handle('src:gsLogin', wrap((u, pw, rem) => sources.gsLogin(u, pw, rem)));
ipcMain.handle('src:gsList', wrap((force) => sources.gsList(force)));
ipcMain.handle('src:gsDownload', wrap((rid) => sources.gsDownload(rid)));
ipcMain.handle('src:gsStatus', wrap(() => sources.gsStatus()));
ipcMain.handle('src:gsLogout', wrap(() => sources.gsLogout()));
ipcMain.handle('update:install', async () => {
  const u = updater.findUpdate();
  if (!u) return false;
  const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['Nu bijwerken', 'Later'], defaultId: 0, message: `RigView ${u.version} is klaar`, detail: 'RigView sluit even af en opent daarna de nieuwe versie. Sla eerst je ontwerp op als je dat nog niet gedaan hebt.' });
  if (r.response !== 0) return false;
  updater.install(u);
  return true;
});
// Opslaan-vraag als echt Mac-venster (blad onder de titelbalk). Antwoord: 'save' | 'discard' | 'cancel'
ipcMain.handle('app:askSave', async (_e, name) => {
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Opslaan', 'Annuleer', 'Niet opslaan'], defaultId: 0, cancelId: 1,
    message: `Wil je de wijzigingen in “${name}” bewaren?`, detail: 'Als je niet bewaart, gaan je wijzigingen verloren.',
  });
  return ['save', 'cancel', 'discard'][r.response] || 'cancel';
});
// Stop-vraag als er niets te bewaren is
ipcMain.handle('app:askQuit', async () => {
  const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Stop', 'Annuleer'], defaultId: 0, cancelId: 1, message: 'RigView stoppen?' });
  return r.response === 0;
});
ipcMain.handle('app:confirmClose', () => { if (win) { win.__forceClose = true; win.close(); } });
ipcMain.handle('app:setTitle', (_e, t) => { if (win) win.setTitle(t); });
ipcMain.handle('app:openExternal', (_e, url) => shell.openExternal(url));
