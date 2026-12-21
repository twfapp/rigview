// RigView – Alle functies op één plek, ingedeeld per menu. De menubalk bovenin, het zoekvenster
// (⌘K) en de knoppen gebruiken deze lijst. Nieuwe functie? Zet hem hier in het juiste menu, dan is
// hij meteen overal te vinden.
import { state, undo, redo, canUndo, canRedo, select, fixtures, setSetting, updateMany } from '../core/store.js';
import { OBJECT_CATALOG } from '../core/library.js';
import { getPrefs, setPref } from '../core/prefs.js';
import { saveDoc } from '../io/files.js';
import { actions } from './actions.js';
import { ctx } from './context.js';
import { copySel, cutSel, paste, hasClip } from './clipboard.js';
import { showHelp } from './help.js';
import { fetchAllRealModels } from './actions/realModels.js';
import { openLogin, accountStatus, logout } from '../ui/account.js';
import { panelList, panelWhere, showPanel, hidePanel } from '../ui/docks.js';
import { LAYOUT_PRESETS, applyPreset } from '../ui/layout.js';
import { VIEW_LAYOUTS } from '../three/multiView.js';

const IS_MAC = /mac/i.test(navigator.platform || navigator.userAgent);
const M = IS_MAC ? '⌘' : 'Ctrl+';
const vp = () => ctx.viewport;
const sel = () => state.selection.length > 0;
const setS = (k) => () => setSetting(k, !state.doc.settings[k]);

export const MENUS = ['Bestand', 'Bewerken', 'Toevoegen', 'Patch', 'Beeld', 'Vensters', 'Bibliotheek', 'Help'];

// { menu, label, key?, run, kw? (extra zoekwoorden), when?() (anders grijs), checked?(), sep? (lijn erboven) }
export function commands() {
  const s = state.doc.settings;
  const PANEL_KEYS = { lib: 'B', scene: 'O', props: 'I', patch: 'P', universe: 'U' };
  const acct = accountStatus();
  return [
    // ---------- Bestand ----------
    { menu: 'Bestand', label: 'Beginscherm (kies je show)…', key: `⇧${M}O`, run: () => import('../ui/startScreen.js').then((m) => m.showStart({ restored: true })), kw: 'start welkom recent shows kiezen' },
    { menu: 'Bestand', label: 'Nieuw ontwerp', key: `${M}N`, run: actions.newDoc, kw: 'leeg begin' },
    { menu: 'Bestand', label: 'Openen…', key: `${M}O`, run: actions.open, kw: 'rigview bestand laden' },
    { menu: 'Bestand', label: 'Opslaan', key: `${M}S`, run: () => saveDoc(), sep: true },
    { menu: 'Bestand', label: 'Opslaan als…', key: `⇧${M}S`, run: () => saveDoc({ saveAs: true }) },
    { menu: 'Bestand', label: 'Bouwschema afdrukken (PDF, A4)…', key: `${M}P`, run: () => import('../io/printPlan.js').then((m) => m.printPlan()), kw: 'print plot pdf bouwtekening fixturelijst maten', sep: true },
    { menu: 'Bestand', label: 'Screenshot opslaan…', key: `⇧${M}P`, run: () => import('./viewbar.js').then((m) => m.screenshot()), kw: 'afbeelding png foto' },
    { menu: 'Bestand', label: 'Patch naar Hog 4…', run: actions.hogPatch, kw: 'export console lichttafel hedgehog' },
    { menu: 'Bestand', label: 'Patchlijst exporteren (CSV)…', run: actions.exportPatch, kw: 'excel export' },
    { menu: 'Bestand', label: 'MVR importeren (Vectorworks, Capture, grandMA3)…', run: () => import('./actions/mvr.js').then((m) => m.importMvr()), kw: 'mvr my virtual rig vectorworks capture depence ma3 openen import', sep: true },
    { menu: 'Bestand', label: 'Opslaan als MVR…', run: () => import('./actions/mvr.js').then((m) => m.exportMvr()), kw: 'mvr my virtual rig vectorworks capture depence ma3 export' },
    { menu: 'Bestand', label: 'Tourboek afdrukken (main + extra zalen, PDF)…', run: () => import('../io/printPlan.js').then((m) => m.printTourBook()), when: () => (state.doc.tour?.versions?.length || 0) > 1, kw: 'tour zalen paklijst verschillen pdf' },
    { menu: 'Bestand', label: 'Invul-patchlijst afdrukken (PDF, om te scannen)…', run: () => import('../io/printPlan.js').then((m) => m.printPatchForm()), kw: 'patch invullen scannen formulier pdf zaal' },
    { menu: 'Bestand', label: 'Ingevulde patchlijst inscannen…', run: () => import('./actions/scanPatch.js').then((m) => m.scanPatchForm()), kw: 'scan foto patch inlezen formulier' },
    { menu: 'Bestand', label: 'Maten afdrukken (PDF, A4)…', run: () => import('../io/printPlan.js').then((m) => m.printPlan({ only: ['maten', 'truss'] })), kw: 'afmetingen hoogte trim pdf print' },
    { menu: 'Bestand', label: 'Maten als tabel (CSV, voor Excel)…', run: () => import('../ui/measurePanel.js').then(async (m) => { const { exportText } = await import('../io/files.js'); exportText(`${state.doc.name || 'Ontwerp'} - maten.csv`, m.measureCsv(), [{ name: 'CSV', extensions: ['csv'] }]); }), kw: 'afmetingen hoogte trim excel' },
    { menu: 'Bestand', label: 'Instellingen…', key: `${M},`, run: () => actions.settings(), kw: 'voorkeuren opties', sep: true },

    // ---------- Bewerken ----------
    { menu: 'Bewerken', nat: 'undo', label: 'Ongedaan maken', key: `${M}Z`, run: undo, when: canUndo },
    { menu: 'Bewerken', nat: 'redo', label: 'Opnieuw', key: `⇧${M}Z`, run: redo, when: canRedo },
    { menu: 'Bewerken', nat: 'cut', label: 'Knippen', key: `${M}X`, run: cutSel, when: sel, sep: true },
    { menu: 'Bewerken', nat: 'copy', label: 'Kopiëren', key: `${M}C`, run: copySel, when: sel },
    { menu: 'Bewerken', nat: 'paste', label: 'Plakken', key: `${M}V`, run: () => paste(), when: hasClip },
    { menu: 'Bewerken', label: 'Dupliceren', key: `${M}D`, run: actions.duplicate, when: sel },
    { menu: 'Bewerken', nat: 'delete', label: 'Verwijderen', key: '⌫', run: actions.remove, when: sel, kw: 'weg wissen delete' },
    { menu: 'Bewerken', nat: 'selectAll', label: 'Alle fixtures selecteren', key: `${M}A`, run: () => select(fixtures().filter((f) => !f.locked).map((f) => f.id)), sep: true },
    { menu: 'Bewerken', label: 'Niets selecteren', key: 'Esc', run: () => select([]) },
    { menu: 'Bewerken', label: 'Selecteren', key: 'Q', run: () => actions.setTool('select'), checked: () => state.tool === 'select', sep: true, kw: 'gereedschap' },
    { menu: 'Bewerken', label: 'Verplaatsen', key: 'W', run: () => actions.setTool('move'), checked: () => state.tool === 'move', kw: 'gereedschap pijlen' },
    { menu: 'Bewerken', label: 'Draaien', key: 'E', run: () => actions.setTool('rotate'), checked: () => state.tool === 'rotate', kw: 'gereedschap roteren' },
    { menu: 'Bewerken', label: 'Meten', key: 'M', run: () => vp().startMeasure(), kw: 'afstand meetlat maat' },
    { menu: 'Bewerken', label: 'Maten-overzicht (alle afmetingen)', run: () => actions.showPanel('maten'), kw: 'afmetingen hoogte trim truss afstand gemeten notities' },
    { menu: 'Bewerken', label: 'Richten op klik', key: 'A', run: actions.aimSelected, when: sel, kw: 'focus aim' },
    { menu: 'Bewerken', label: 'Alles ontgrendelen', run: () => updateMany(state.doc.objects.filter((o) => o.locked).map((o) => o.id), { locked: false }, { label: 'Ontgrendeld' }), when: () => state.doc.objects.some((o) => o.locked), sep: true },
    { menu: 'Bewerken', label: 'Alles tonen', run: () => updateMany(state.doc.objects.filter((o) => o.hidden).map((o) => o.id), { hidden: false }, { label: 'Getoond' }), when: () => state.doc.objects.some((o) => o.hidden) },

    // ---------- Toevoegen ----------
    { menu: 'Patch', label: 'Type wijzigen (change type)…', run: () => import('./actions/changeType.js').then((m) => m.changeTypeDialog()), kw: 'change type fixturetype mode wisselen ander type' },
    { menu: 'Patch', label: 'Fixturetype van selectie bewerken (kanalen)…', run: () => import('./actions/changeType.js').then((m) => m.editTypeOf()), kw: 'kanalen wisselen volgorde fixturetype bewerken edit' },
    { menu: 'Bewerken', label: 'Selecteer alle lampen van dit type', key: '⇧⌘A', run: () => state.selection[0] && import('./actions/changeType.js').then((m) => m.selectSameType(state.selection[0])), kw: 'selecteren zelfde type alle' },
    { menu: 'Bibliotheek', label: 'Fixturecheck: staan al mijn lampen erin?…', run: () => import('./actions/fixtureCheck.js').then((m) => m.fixtureCheck()), kw: 'fixture check lijst tour rider controleren modes kanalen ontbreekt' },
    { menu: 'Bestand', label: 'Tour: zaal toevoegen…', run: () => import('../ui/tourPanel.js').then((m) => m.newVenue()), kw: 'tour zaal theater versie master huisrig' },
    { menu: 'Bestand', label: 'Tour: overzicht en verschillen', run: () => showPanel('tour'), kw: 'tour zaal verschillen master' },
    { menu: 'Toevoegen', label: 'Lampen op een truss hangen (aantal, verdeeld)…', run: () => import('./actions/hangMany.js').then((m) => m.hangDialog({ ids: state.selection.filter((id) => state.doc.objects.find((o) => o.id === id)?.type === 'fixture') })), kw: 'truss ophangen aantal verdelen meerdere lampen hangen' },
    { menu: 'Toevoegen', label: 'Zaal of decor uit 3D-bestand…', run: () => import('./actions/venueModel.js').then((m) => m.importVenueModel()), kw: 'zaal 3d model obj glb sketchup dae fbx 3ds decor theater importeren' },
    { menu: 'Bestand', label: 'Back-ups openen…', run: () => window.rigview?.openBackups ? window.rigview.openBackups() : null, kw: 'backup back-up herstellen kwijt' },
    { menu: 'Toevoegen', label: 'Zaal bouwen (wanden, stoelen, balkon)…', run: () => import('./actions/venue.js').then((m) => m.venueDialog()), kw: 'theater zaal venue tribune stoelen balkon' },
    { menu: 'Toevoegen', label: 'Fixture uit de bibliotheek…', key: `${M}F`, run: () => actions.showPanel('lib'), kw: 'lamp moving head zoeken' },
    { menu: 'Toevoegen', label: 'Fixture online zoeken (GDTF Share)…', run: () => actions.fixtureBrowser('gdtf'), kw: 'download lamp' },
    { menu: 'Toevoegen', label: 'GDTF-bestand importeren…', run: actions.importGdtf, kw: 'gdtf file' },
    { menu: 'Toevoegen', label: 'Eigen fixture maken (fixture-editor)…', run: () => actions.fixtureEditor(), kw: 'builder profiel kanalen' },
    ...OBJECT_CATALOG.filter((o) => o.type !== 'floor').map((o, i) => ({ menu: 'Toevoegen', label: o.name, sep: i === 0, run: () => actions.addItem({ kind: 'object', type: o.type, style: o.defaults.style }), kw: 'object decor' })),

    // ---------- Patch ----------
    { menu: 'Patch', label: 'Patchvenster', key: 'P', run: () => actions.showPanel('patch') },
    { menu: 'Patch', label: 'Universes (512-raster)', key: 'U', run: () => actions.showPanel('universe') },
    { menu: 'Patch', label: 'Automatisch patchen…', run: actions.autoPatchDialog, kw: 'adressen dmx', sep: true },
    { menu: 'Patch', label: 'Hernummeren…', run: actions.renumberDialog, when: sel, kw: 'fixturenummers' },
    { menu: 'Patch', label: 'Patch wissen van selectie', run: () => updateMany(state.selection, { address: null }, { label: 'Patch gewist' }), when: sel },
    { menu: 'Patch', label: 'Naar Hog 4…', run: actions.hogPatch, kw: 'console lichttafel export hedgehog' },
    { menu: 'Patch', label: 'Patchlijst (CSV, voor Excel)…', run: actions.exportPatch },
    { menu: 'Patch', label: 'Console koppelen (Art-Net / sACN)…', run: () => actions.showPanel('net'), kw: 'netwerk ip dmx ingang hog', sep: true },
    { menu: 'Patch', label: 'DMX-monitor', run: () => actions.showPanel('dmx'), kw: 'kanalen waarden live' },
    { menu: 'Patch', label: 'Programmer (testen zonder tafel)', run: () => actions.showPanel('prog'), kw: 'testpatroon kleur gobo' },
    { menu: 'Patch', label: 'Patch-check (live DMX vergelijken met de patch)', run: () => { actions.showPanel('pcheck'); import('../core/patchCheck.js').then((m) => { if (!m.check.running) m.startCheck(); }); }, kw: 'controle fout adres universe hog data geen', sep: true },
    { menu: 'Patch', label: 'DMX opnemen en afspelen', run: () => actions.showPanel('rec'), kw: 'opname record playback afspelen show zonder console klant' },
    { menu: 'Patch', label: 'Invul-patchlijst afdrukken (PDF)…', run: () => import('../io/printPlan.js').then((m) => m.printPatchForm()), kw: 'formulier scannen zaal' },
    { menu: 'Patch', label: 'Ingevulde patchlijst inscannen…', run: () => import('./actions/scanPatch.js').then((m) => m.scanPatchForm()), kw: 'scan foto inlezen' },

    // ---------- Beeld ----------
    { menu: 'Beeld', label: 'Stage (licht & haze)', key: 'Tab', run: () => setSetting('viewMode', 'stage'), checked: () => s.viewMode !== 'build' },
    { menu: 'Beeld', label: 'Bouwen (droog, maten)', key: 'Tab', run: () => setSetting('viewMode', 'build'), checked: () => s.viewMode === 'build' },
    { menu: 'Beeld', label: '3D-aanzicht', key: '1', run: () => vp().setView('persp'), sep: true },
    { menu: 'Beeld', label: 'Bovenaanzicht (plot)', key: '2', run: () => vp().setView('top') },
    { menu: 'Beeld', label: 'Vooraanzicht', key: '3', run: () => vp().setView('front') },
    { menu: 'Beeld', label: 'Zijaanzicht', key: '4', run: () => vp().setView('side') },
    { menu: 'Beeld', label: 'Alles in beeld', key: 'F', run: () => vp().frameObjects() },
    { menu: 'Beeld', label: 'Kijken vanaf een stoel…', run: () => import('./viewpoints.js').then((m) => m.pickSeat()), kw: 'zaal publiek zitplaats camera', sep: true },
    { menu: 'Beeld', label: 'Huidige kijkpositie bewaren…', run: () => import('./viewpoints.js').then((m) => m.saveCurrent()), kw: 'camera view opslaan' },
    { menu: 'Beeld', label: 'Zaalfoto of -video als achtergrond…', run: () => import('./viewpoints.js').then((m) => m.addPhoto()), kw: 'foto video film zaal achtergrond theater realistisch vooraanzicht' },
    { menu: 'Beeld', label: 'Fixturenummers', key: 'L', run: setS('labels'), checked: () => !!s.labels, sep: true },
    { menu: 'Beeld', label: 'Uitlijnen op raster', key: 'S', run: setS('snap'), checked: () => !!s.snap, kw: 'snap' },
    { menu: 'Beeld', label: 'Meerdere aanzichten', items: Object.entries(VIEW_LAYOUTS).map(([k, n]) => ({ label: n, checked: String(getPrefs().views.layout) === k, onClick: () => setPref('views.layout', k) })), sep: true, run: () => actions.settings('vensters'), kw: 'vier views splitsen' },
    { menu: 'Beeld', label: 'Rendering en kwaliteit…', run: () => actions.settings('weergave'), kw: 'haze bloom schaduw snelheid fps traag' },
    { menu: 'Beeld', label: 'Uiterlijk / thema…', run: () => actions.settings('thema'), kw: 'kleuren donker licht' },

    // ---------- Vensters ----------
    ...panelList().map((p, i) => ({ menu: 'Vensters', label: p.title().replace(/ \(\d+\)$/, ''), key: PANEL_KEYS[p.id], checked: () => panelWhere(p.id) !== 'hidden', run: () => (panelWhere(p.id) === 'hidden' ? showPanel(p.id) : hidePanel(p.id)), kw: 'venster paneel tonen verbergen' })),
    ...Object.entries(LAYOUT_PRESETS).map(([k, p], i) => ({ menu: 'Vensters', label: `Indeling: ${p.name}`, sep: i === 0, run: () => applyPreset(k), kw: 'layout' })),
    { menu: 'Vensters', label: 'Vensters instellen…', run: () => actions.settings('vensters'), sep: true },

    // ---------- Bibliotheek ----------
    { menu: 'Bibliotheek', label: 'Bibliotheek tonen / zoeken', key: `${M}F`, run: () => actions.showPanel('lib'), kw: 'fixtures lampen' },
    { menu: 'Bibliotheek', label: acct.saved ? `GDTF Share: ingelogd als ${acct.user}` : 'Inloggen bij GDTF Share…', run: openLogin, kw: 'account login wachtwoord gdtf share inloggen', sep: true },
    { menu: 'Bibliotheek', label: 'Uitloggen bij GDTF Share', run: logout, when: () => accountStatus().saved, kw: 'account' },
    { menu: 'Bibliotheek', label: 'Fixture zoeken in GDTF Share…', run: () => actions.fixtureBrowser('gdtf'), kw: 'download' },
    { menu: 'Bibliotheek', label: 'Echte 3D-modellen ophalen (alle lampen)', run: fetchAllRealModels, kw: 'gdtf model fabrikant' },
    { menu: 'Bibliotheek', label: 'GDTF-bestand importeren…', run: actions.importGdtf, sep: true },
    { menu: 'Bibliotheek', label: 'Fixture-editor…', run: () => actions.fixtureEditor(), kw: 'builder eigen fixture kanalen bewerken' },
    { menu: 'Bibliotheek', label: 'Bibliotheek-instellingen…', run: () => actions.settings('bibliotheek'), sep: true },

    // ---------- Help ----------
    { menu: 'Help', label: 'Zoek een functie…', key: `${M}K`, run: () => import('../ui/palette.js').then((m) => m.openPalette()), kw: 'zoeken commando' },
    { menu: 'Help', label: 'Snel op weg', run: showHelp, kw: 'handleiding uitleg' },
    { menu: 'Help', label: 'Sneltoetsen', run: () => actions.settings('toetsen'), kw: 'toetsenbord shortcuts' },
    { menu: 'Help', label: 'Hog koppelen (Art-Net)', run: () => actions.showPanel('net'), kw: 'netwerk art-net' },
    { menu: 'Help', label: 'Over RigView & updates', run: () => actions.settings('over'), kw: 'versie update', sep: true },
  ];
}

// Menu-items voor contextMenu() van één menu
export function menuItems(menu) {
  const out = [];
  for (const c of commands().filter((x) => x.menu === menu)) {
    if (c.sep && out.length) out.push('-');
    out.push({ label: c.label, key: c.items ? null : c.key, items: c.items, checked: c.checked?.(), disabled: c.when ? !c.when() : false, onClick: c.run });
  }
  return out;
}
