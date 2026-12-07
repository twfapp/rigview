// RigView – opstartbestand. Hier wordt alles aan elkaar geknoopt; de echte logica zit in de mappen:
//   src/core   – ontwerpdata, fixturebibliotheek, DMX-vertaling
//   src/three  – 3D-weergave
//   src/ui     – panelen (bovenbalk, links, rechts, onder, fixture-editor)
//   src/app    – acties, sneltoetsen, menu's, Electron-koppeling
//   src/io     – openen/opslaan/exporteren
// Zie ARCHITECTUUR.md voor “welk onderdeel staat in welk bestand”.
import { state, loadDoc } from './core/store.js';
import { theaterDoc } from './core/templates.js';
import { Viewport } from './three/viewport.js';
import { initTopbar } from './ui/topbar.js';
import { initLeft } from './ui/left.js';
import { initRight } from './ui/right.js';
import { initBottom } from './ui/bottom.js';
import { toast } from './ui/dom.js';
import { isElectron } from './io/files.js';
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
  const auto = localStorage.getItem('rigview:autosave');
  if (auto) { loadDoc(JSON.parse(auto), localStorage.getItem('rigview:autosave-path') || null); restored = true; }
} catch (e) { /* negeren */ }
if (!restored) loadDoc(theaterDoc());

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
window.__rv = { viewport: ctx.viewport, state };
ctx.viewport.syncAll();
ctx.viewport.onSettings(state.doc.settings);

// Thema, panelen en indeling
initThemes();
initTopbar(document.getElementById('topbar'), actions);
initLeft(document.getElementById('left'), actions);
initRight(document.getElementById('right'), actions);
initBottom(document.getElementById('bottom'), actions);
initLayout();
initMultiView(ctx.viewport);

// Bediening
initViewbar();
initDragDrop();
initContextMenu();
initKeyboard();
initAutosave();
if (isElectron) initElectron();
ctx.viewport.setTool('move');

if (restored) toast('Laatste sessie hersteld');
setTimeout(() => ctx.viewport.frameObjects(), 60);
