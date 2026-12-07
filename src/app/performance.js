// RigView – kwaliteit per Mac (niet per ontwerp) + veilige modus na een vastloper.
// - Eerste keer: kwaliteit kiezen op basis van de grafische kaart (Intel → Snel, AMD → Gemiddeld, Apple → Mooi).
// - Is RigView de vorige keer niet netjes afgesloten (crash), dan start hij in 'Snel' en meldt dat.
import { state, on } from '../core/store.js';
import { toast } from '../ui/dom.js';

const KEY_Q = 'rigview:quality';
const KEY_RUN = 'rigview:running';

export function gpuName(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch (e) { return ''; }
}

function autoQuality(gpu) {
  if (/apple|m\d/i.test(gpu)) return 'high';
  if (/radeon|amd|nvidia|geforce/i.test(gpu)) return 'medium';
  return 'low'; // Intel en onbekend: voorzichtig
}

// Aanroepen vóór de 3D-weergave start (alleen localStorage nodig)
export function initPerformance(getGpu) {
  let crashed = false;
  try { crashed = localStorage.getItem(KEY_RUN) === '1'; localStorage.setItem(KEY_RUN, '1'); } catch (e) {}
  window.addEventListener('beforeunload', () => { try { localStorage.removeItem(KEY_RUN); } catch (e) {} });

  let q = null;
  try { q = localStorage.getItem(KEY_Q); } catch (e) {}
  if (!q) q = autoQuality(getGpu());
  if (crashed) { q = 'low'; setTimeout(() => toast('RigView is vorige keer vastgelopen. Ik start in de stand “Snel”.', 6000), 800); }
  state.doc.settings.quality = q;
  state.doc.settings.shadows = state.doc.settings.shadows && q === 'high';

  // kwaliteit is een eigenschap van deze Mac: bewaren bij wijzigen, en bij laden van een ander ontwerp terugzetten
  on('settings', (s) => { try { localStorage.setItem(KEY_Q, s.quality); } catch (e) {} });
  on('doc', ({ reason }) => { if (reason === 'load') { try { state.doc.settings.quality = localStorage.getItem(KEY_Q) || q; } catch (e) {} } });
}

// Netjes afsluiten registreren (Electron sluit via confirmClose)
export function markCleanExit() { try { localStorage.removeItem(KEY_RUN); } catch (e) {} }
