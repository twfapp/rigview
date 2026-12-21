// RigView – opstartbestand. Hier wordt alles aan elkaar geknoopt; de echte logica zit in de mappen:
//   src/core   – ontwerpdata, fixturebibliotheek, DMX-vertaling
//   src/three  – 3D-weergave
//   src/ui     – panelen (bovenbalk, links, rechts, onder, fixture-editor)
//   src/app    – acties, sneltoetsen, menu's, Electron-koppeling
//   src/io     – openen/opslaan/exporteren
// Zie ARCHITECTUUR.md voor “welk onderdeel staat in welk bestand”.
import { ingestFrames } from './core/dmx.js';
import { state, loadDoc, setDirty } from './core/store.js';
import { theaterDoc, DEMO_SPOT_CATALOG } from './core/templates.js';
import { Viewport } from './three/viewport.js';
import { initTopbar } from './ui/topbar.js';
import { initLibraryPanel } from './ui/libraryPanel.js';
import { initScenePanel } from './ui/scenePanel.js';
import { initUniversePanel } from './ui/universePanel.js';
import { initMeasurePanel } from './ui/measurePanel.js';
import { initTourPanel } from './ui/tourPanel.js';
import { initLivePanels } from './ui/livePanels.js';
import { initViewpoints } from './app/viewpoints.js';
import { initDocks } from './ui/docks.js';
import { initRight } from './ui/right.js';
import { initBottom } from './ui/bottom.js';
import { toast } from './ui/dom.js';
import { isElectron, readAutosave } from './io/files.js';
import { ctx } from './app/context.js';
import { actions } from './app/actions.js';
import { initDragDrop } from './app/dragdrop.js';
import { initContextMenu } from './app/contextmenu.js';
import { initViewbar } from './app/viewbar.js';
import { initKeyboard } from './app/keyboard.js';
import { initElectron } from './app/electron.js';
import { initAutosave } from './app/document.js';
import { initPerformance } from './app/performance.js';
import { initThemes } from './ui/themes.js';
import { initLayout } from './ui/layout.js';
import { initMultiView } from './three/multiView.js';

if (isElectron && navigator.platform.toLowerCase().includes('mac')) document.body.classList.add('mac');

// Laatste sessie herstellen, anders het demotheater
let restored = false;
try {
  const auto = readAutosave();
  if (auto) {
    const ap = localStorage.getItem('rigview:autosave-path') || null;
    const d = JSON.parse(auto);
    loadDoc(d, ap); restored = true;
    // nooit als bestand opgeslagen: telt als niet-opgeslagen, zodat afsluiten/nieuwe show eerst vraagt
    if (!ap && (d.objects || []).length > 1) setDirty(true);
  }
} catch (e) { /* negeren */ }
if (!restored) loadDoc(theaterDoc());
// demo-spot (echte lamp) in Mijn bibliotheek zetten als die er nog niet is
import('./app/actions/importCatalog.js').then((m) => m.importCatalog(DEMO_SPOT_CATALOG, { quiet: true })).catch(() => {});

// Kwaliteit voor deze Mac + veilige modus na crash (vóór de 3D-weergave, zodat er nooit te zwaar gestart wordt)
initPerformance(() => {
  // GPU-naam opvragen met een los mini-canvas
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch (e) { return ''; }
});

// 3D-weergave
ctx.viewport = new Viewport(document.getElementById('viewport'));
ctx.center = document.getElementById('center');
window.__rv = { viewport: ctx.viewport, state, ingestFrames, printHtml: (o) => import('./io/printPlan.js').then((m) => m.buildPrintHtml(o)) };
ctx.viewport.syncAll();
ctx.viewport.onSettings(state.doc.settings);

// Thema, panelen en indeling
initThemes();
initTopbar(document.getElementById('topbar'), actions);
initDocks();
initLibraryPanel(actions);
initScenePanel(actions);
initRight(actions);
initBottom(actions);
initUniversePanel();
initMeasurePanel();
initTourPanel();
initLivePanels();
initViewpoints();
initLayout();
initMultiView(ctx.viewport);

// Bediening
initViewbar();
initDragDrop();
initContextMenu();
initKeyboard();
initAutosave();
// lampen in Mijn bibliotheek de nieuwste kleur- en gobodata geven
setTimeout(() => import('./app/actions/importCatalog.js').then((m) => m.refreshCatalogTypes()).catch(() => {}), 2500);
// eenmalig: Luma 1500SH-lampen in het ontwerp op het exacte Prolights-profiel (37 kan.) zetten
setTimeout(async () => {
  try {
    const { state, getType, updateMany } = await import('./core/store.js');
    const fx = state.doc.objects.filter((o) => o.type === 'fixture' && /luma\s*1500\s*sh/i.test(getType(o.typeId)?.name || '') && !String(o.typeId).includes('rv-prolights-luma1500sh'));
    if (!fx.length) return;
    const { importCatalog } = await import('./app/actions/importCatalog.js');
    const types = await importCatalog('rv-prolights-luma1500sh', { quiet: true });
    const t37 = types.find((t) => /37/.test(t.catalog?.mode)) || types[0];
    updateMany(fx.map((o) => o.id), { typeId: t37.id }, { label: 'Luma 1500SH → 37 kanalen' });
    const { toast } = await import('./ui/dom.js');
    toast(`${fx.length}× Luma 1500SH omgezet naar het Prolights-profiel 37 kanalen (STD). Dimmer = kanaal 8, zoals op de Hog.`, 7000);
  } catch (e) { console.error(e); }
}, 4000);
setTimeout(() => import('./app/actions/realModels.js').then((m) => m.upgradeRealModelWheels()).catch(() => {}), 6000);
if (isElectron) initElectron();
ctx.viewport.setTool('move');

// beginscherm: kies je show (verder waar je was, recent, openen of nieuw)
if (isElectron && window.rigview.startReady) {
  // Mac-app: het beginvenster is een eigen klein venster; de keuze komt hier binnen
  import('./ui/startScreen.js').then(async (m) => {
    window.rigview.onStartChoice((c) => m.runChoice(c));
    const c = await window.rigview.startReady(); if (c) m.runChoice(c);
  });
} else import('./ui/startScreen.js').then((m) => m.showStart({ restored })).catch(() => { if (restored) toast('Laatste sessie hersteld'); });
setTimeout(() => ctx.viewport.frameObjects(), 60);
