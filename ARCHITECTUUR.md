# RigView – welk onderdeel staat waar

Elk onderdeel heeft een eigen bestand. Wil je één ding aanpassen, dan hoef je alleen dat bestand te openen; de rest blijft ongemoeid.

## Mac-app (Electron)
| Onderdeel | Bestand |
|---|---|
| Venster, menubalk, opslaan/openen-dialogen | `electron/main.cjs` |
| Art-Net- en sACN-ontvanger (netwerk) | `electron/dmx.cjs` |
| Brug tussen app en venster | `electron/preload.cjs` |
| Mappen (Shows, Bouwschemas, Exports, Back-ups, Updates) | `electron/folders.cjs` |
| Zelf-updater (~/Documents/rigview/Updates) | `electron/updater.cjs` |
| Online fixturebronnen (Open Fixture Library, GDTF Share-login) | `electron/fixtureSources.cjs` |

## Ontwerpdata en logica (`src/core`)
| Onderdeel | Bestand |
|---|---|
| Ontwerp, selectie, ongedaan maken, patch-hulpfuncties | `store.js` |
| Generieke fixtures (incl. zaal- en werklicht), kanaalfuncties, objectenlijst | `library.js` |
| Kleur- en gobowielen uitlezen (naam/Kelvin → kleur, gobonaam → passende gobo via `data/goboWords.json`, 2e wiel, prismakaart) | `wheels.js` |
| DMX → lichtstand (dimmer, kleur, pan/tilt, zoom, strobe) | `dmx.js` |
| Testpatroon zonder console | `testpattern.js` |
| Netwerkinstellingen naar de Mac-app sturen | `network.js` |
| Mijn bibliotheek (fixtures voor alle ontwerpen op deze Mac) | `userLibrary.js` |
| App-voorkeuren per Mac (thema, vensters, aanzichten, bronnen) | `prefs.js` |
| Doorzoekbare GDTF Share-lijst | `gdtfShareIndex.js` |
| Startontwerpen (leeg, theaterdemo) | `templates.js` |

## 3D-weergave (`src/three`)
| Onderdeel | Bestand |
|---|---|
| Renderer, scène, renderlus, kwaliteit | `viewport.js` |
| Aanzichten (3D/boven/voor/zij), inzoomen | `camera.js` |
| Ontwerp → 3D-objecten, fixture-labels | `views.js` |
| Klikken, selecteren, rechthoek, richten, verplaatsen | `selection.js` |
| Licht per frame: bundels, lens, lichtpool, schaduwen, prisma (3 bundels) | `fixtureRender.js` |
| Bundel-shader (3 lagen + gobo), lichtvlek met geprojecteerde gobo, lensgloed | `beam.js` |
| Gobo-afbeeldingen laden als textuur | `gobos.js` |
| 3D-modellen van truss, toneel, fixtures, enz. | `builders.js` |
| 3D-modellen van instrumenten en podiumspullen (type `prop`) | `props.js` (soorten en maten in `core/props.js`) |
| Echte fabrikant-modellen uit GDTF (3ds/glb opslaan, laden, pan/tilt-boom) | `gdtfModels.js` |
| Stage/Bouwen-weergave, maatlabels, richtlijnen, meetlat | `buildMode.js` |
| Extra aanzicht-vak (zuinig, eigen camera) | `viewCell.js` |
| Indeling van de vakken (1/2/3/4) | `multiView.js` |
| Gedeelde constanten (kwaliteitsstanden) | `constants.js` |

## Panelen (`src/ui`)
| Onderdeel | Bestand |
|---|---|
| Vensters (tabbladen links/rechts/onder, verplaatsen, verbergen) | `docks.js` |
| Alle functies per menu (menubalk, ⌘K, knoppen) — nieuwe functie? hier toevoegen | `../app/commands.js` |
| Bovenbalk (menubalk, gereedschap, Stage/Bouwen, zoeken, account, DMX) | `topbar.js` |
| Zoek een functie (⌘K) | `palette.js` |
| GDTF Share-account (knop rechtsboven, inlogvenster) | `account.js` |
| Venster Bibliotheek: merk → model → mode, A–Z, zoeken, objecten | `libraryPanel.js` |
| Venster Ontwerp: objectenboom | `scenePanel.js` |
| Venster Eigenschappen | `right.js` |
| Vensters Patch, Programmer, DMX-monitor, Netwerk | `bottom.js` |
| Venster Universes (512-kanalenraster, slepen = herpatchen) | `universePanel.js` |
| Venster Maten (toneel, trussen, afstanden, gemeten maten, notities, CSV) | `measurePanel.js` |
| Lichtplot en podiumplan in het bouwschema (tekeningen, teksten zoeken een vrije plek) | `../io/plots.js` |
| Bouwschema als PDF (A4: plot, truss-aanzichten, maten, fixturelijst, patch) | `../io/printPlan.js` |
| Kijkposities, kijken vanaf een stoel, zaalfoto als achtergrond | `../app/viewpoints.js` |
| Zaal bouwen (wanden, tribune, balkon) | `../app/actions/venue.js` |
| Fixture-editor | `fixtureEditor.js` |
| Instellingen (pagina's) | `settings.js` |
| Thema's | `themes.js` |
| Sleepranden en kant-en-klare indelingen | `layout.js` |
| Fixtures zoeken (ingebouwd + GDTF Share) | `fixtureBrowser.js` |
| Knoppen, invoervelden, pop-ups, iconen | `dom.js` |
| Kleuren en opmaak | `../style.css` |

## Bediening (`src/app`)
| Onderdeel | Bestand |
|---|---|
| Lijst van alle acties (startpunt om te zoeken) | `actions.js` |
| Toevoegen uit bibliotheek, automatisch patchen/richten | `actions/place.js` |
| Ophangen, loskoppelen, truss vullen | `actions/rig.js` |
| Nummeren, patchen, CSV-export | `actions/patch.js` |
| Richten op klik | `actions/aim.js` |
| Verdelen en uitlijnen | `actions/align.js` |
| GDTF importeren (knop + slepen op het venster) | `actions/importGdtf.js` |
| Fixture uit de ingebouwde bibliotheek toevoegen | `actions/importCatalog.js` |
| Fixture van GDTF Share downloaden | `actions/importGdtfShare.js` |
| Nieuw, niet-opgeslagen wijzigingen, autosave | `document.js` |
| Sneltoetsen | `keyboard.js` |
| Rechtsklikmenu's (3D-object, lege plek; ook Ctrl+klik/2 vingers) | `contextmenu.js` |
| Kopiëren / knippen / plakken | `clipboard.js` |
| Echte 3D-modellen voor bibliotheeklampen ophalen uit GDTF Share | `actions/realModels.js` |
| Patch naar de lichttafel (MagicQ-CSV, Hog-patchlijst) | `actions/consoleExport.js` |
| Slepen naar de 3D-weergave | `dragdrop.js` |
| Knoppen in de 3D-weergave, screenshot | `viewbar.js` |
| Koppeling met de Mac-app (DMX, menu, sluiten) | `electron.js` |
| Hulpvenster | `help.js` |
| Kwaliteit per Mac, GPU-herkenning, veilige modus na crash | `performance.js` |

## Bestanden (`src/io`)
| Onderdeel | Bestand |
|---|---|
| Openen, opslaan, exporteren (CSV/PNG) | `files.js` |
| GDTF-bestanden lezen (fixture + modes + kanalen + kleurwiel) | `gdtf.js` |
| Open Fixture Library-bestanden omzetten | `ofl.js` |
| Ingebouwde fixturebibliotheek (± 2200 fixtures, QLC+ + OFL; opnieuw maken met `scripts/build-catalog.mjs`) | `../data/fixture-catalog.json` + `public/gobos/` |
| Extra fixtures die niet in QLC+/OFL zitten (Ayra BSW, Elation Fuze, Prolights) | `../data/extraFixtures.js` |
| Bibliotheek-items omzetten naar fixturetypes | `catalog.js` |
| Toegang tot de online bronnen vanuit het venster | `sources.js` |

## Testen
- `npm run web` – draait de app in de browser (zonder netwerk-DMX)
- `npm start` – draait de Mac-app
- `npm run test:artnet` – stuurt een test-Art-Net-signaal


## Gobo's en prisma in beeld (1.0.3)
- `three/beam.js`: open bundel = analytisch (snel). Met gobo of prisma marcheert de shader door de kegel (`uMarch`, `uSteps` per kwaliteit), zodat alleen de scherpe gobo-stralen zichtbaar zijn. Prisma = tot 8 beelden (`setFacets`, rond of lineair); de lichtvlek gebruikt dezelfde `pattern()`.
- `io/gdtf.js`: leest 2e kleur- en gobowiel, gobo-afbeeldingen tot 400 kB, prismawiel met facetten (`prismMap`).
- `actions/realModels.js`: bij het ophalen van het echte model worden ook de wielen van de fabrikant overgenomen (`gdtfWheels`).

## Intensiteit en shutter (1.0.4)
- `scripts/build-catalog.mjs`: shutter-indeling volgt eerst de QLC-presets (ShutterOpen/Close/Strobe…), los "Off"/"No strobe" = open. "Rotating gobo wheel" is een gobokanaal, niet de rotatie.
- `core/dmx.js`: meerdere dimmers = master × felste cel. Shutter-vangnet (`settings.shutterGuard`, standaard aan): dimmer open + shutter >1,2 s 'dicht' volgens profiel → toch licht, gemeld in Live DMX.
- `actions/importCatalog.js`: ververst ook kanaalfuncties van lampen in Mijn bibliotheek (alleen bij gelijke lengte).
- Demo: 3× Martin MAC Quantum Profile (Basic, 19 kan.) op universe 1, adres 301/321/341.

## 1.0.6
- Lichtvlek: vlak groot genoeg voor schuine inval (geen vierkant afgeknipte gobo's meer).
- Iris (`uIris`), frost en optioneel focus (`settings.simFocus`, `uBlur`) in `beam.js` / `fixtureRender.js`.
- `ui/wheelFix.js`: "✎" bij kleurwiel/gobo in Live DMX → juiste gobo/kleur kiezen, opgeslagen in Mijn bibliotheek (`wheelsEdited`).
- `three/venueModel.js` + `actions/venueModel.js`: zaal/decor importeren (.glb .gltf .obj .3ds .dae .fbx .stl), eenheid automatisch, BVH-raycast (three-mesh-bvh).
- Back-ups: `~/Documents/rigview/Back-ups/<naam>/` bij elke keer opslaan en elke 10 min (laatste 40), menu Bestand → Back-ups openen.

## 1.0.7
- `actions/hangMany.js`: lampen met aantal op een truss hangen (nieuw uit bibliotheek, of geselecteerde), verdelen: gelijk (halve ruimte aan uiteinden), rand tot rand, vaste afstand; bestaande lampen meeverdelen; afwisselen met tweede type. Truss-menu: "Lampen op deze truss gelijk verdelen".
- Zaalvideo als achtergrond (`viewpoints.js`, VideoTexture, opgeslagen in de modelopslag). CSP `media-src blob:`.

## 1.0.8
- ChamSys/MagicQ uit de interface (code voor de CSV blijft in consoleExport.js, niet meer bereikbaar). Hog-instructies: processor → Output → Art-Net mapping.

## 1.0.9
- Gobo- en prismarotatie volgens de gangbare indeling (0–127 index, 128–189 draaien, 190–193 stop, 194–255 andere kant) in `dmx.js` → `rotChannel()`.
- Ayra ERO 150BSW: 17-kanaals indeling exact uit de handleiding (`extraFixtures.js`), met shutter-, kleur-, gobo-, prisma- en frostbereiken. Oude "(≈)"-modes in Mijn bibliotheek worden automatisch bijgewerkt.

## 1.0.10
- Ophangen: keuze voor lampen die er al hangen (laten hangen / meeverdelen / vervangen; standaard laten hangen), voorbeeldbalk met klikbare lampen om plekken te wisselen, `swapFixtures()` in rechtsklikmenu ("Plekken wisselen" bij 2 lampen).

## 1.0.11
- Prolights Luma 1500SH exact uit de handleiding: 37 Ch (STD) en 38 Ch (EXT). Nieuwe typevelden `goboRotMode: index` en `prismSpin` (prisma-kanaal met ingebouwde rotatie). Eenmalige omzetting van Luma 1500SH-lampen in het ontwerp naar 37 kan. (main.js).
- 1.0.12: Luma 1500SH 37 kan. met intensity op kanaal 1 (zoals de Hog-bibliotheek).
- 1.0.13: lens minder fel (I×1,6 i.p.v. ×6) en bloom op hogere resolutie: geen witte blokjes meer bij lampen die naar de camera wijzen.

## 1.1.0
- `ui/tourPanel.js` (venster Tour): masterrig + zaalversies in `doc.tour` (`versions[{id,name,city,date,notes,objects,customTypes}]`, `active`). Wisselen bergt de huidige objecten op en laadt de andere (`loadDoc`). `compare()` geeft verschillen met de master: ontbreekt/extra/ander type/patch/verplaatst (lokaal t.o.v. truss), trussen op naam (lengte/hoogte/voor-achter). Bouwschema-PDF krijgt de zaalnaam.
- `actions/fixtureCheck.js` (Bibliotheek → Fixturecheck): lijst plakken, per regel aantal/kanalen/mode herkennen, zoeken in Mijn bibliotheek, ingebouwd en GDTF Share; status ✓ ≈ ? ! ~ ✗, resultaat kopiëren.
- Animatiewiel: kanalen met "anim" in de naam (of GDTF AnimationWheel) → `anim`/`animRot`; schuivende breakup-textuur (`animTexture()`) in `beam.js`, ook in de lichtvlek. Programmer: vinkje Animatiewiel.
- 1.1.1: `actions/changeType.js`: type wijzigen voor selectie (patch blijft, waarschuwt bij overlap), alle lampen van dit type selecteren (⇧⌘A), type bewerken voor alle lampen of als kopie voor de selectie. Fixture-editor: kanalen omhoog/omlaag en "Wissel kanaal X met Y".
- 1.1.2: `core/capParse.js`: rotatie- en prismabereiken uit QLC+/OFL-teksten (goboRotMap, prismMap met facetten/lineair, prismSpin, prismRotMap) → gobo/prisma-snelheid en richting per lamp zoals de handleiding. Raymarch: aantal stappen naar padlengte, ruis zonder patroon, verre bundels zachter (geen streepjes). Lichtvlek zacht afgesneden langs randen. Luma 1500SH 37 kan. = Hog-indeling (dimmer 8, 21 prism/frost, 22 prism rot). Fixturecheck: groter invoerveld, tabel met uitkomst en wat te doen.
- 1.1.3: framing-blades (Blade 1A/1B…, Frame n Pos/Rot, Framing shutter n Movement/Swivelling, blade-rotatie) via kanaalnamen in `dmx.js` → `out.blades`; shader snijdt beeld af per blade (`uBladeA/B`, `uBladeRot`). Blade-kanalen die als shutter waren herkend tellen niet meer als shutter.
- 1.1.4: Luma 1500SH bereiken exact (handleiding p.22/24): kleur/gobo per 7 waarden + blackout/shake/spin, gobo-rotatiefunctie (`goboRotFnMap`: stand/rechtsom/linksom), prisma-rotatie op 22 (`prismRotMap`). Geen flits bij laden van een nieuwe gobo (vorige textuur blijft). Framing: echte lamp bijna uit (geen rond schijnsel). Resolutie springt niet meer heen en weer (wachttijd verdubbelt na terugval).
- 1.1.5: echte gobo-afbeeldingen en kleuren uit GDTF Share ook voor exacte RigView-profielen (Luma 1500SH): `gdtfSlots` (alle wielen van de fabrikant, zonder Open) worden per slotnummer in de eigen bereiken gezet (`applySlots`, "Gobo 3 shake" → 3e gobo). Wordt bij het opstarten opnieuw opgehaald voor lampen die nog geen `gdtfSlots` hebben.
- 1.1.6: regel: gobo's en kleuren altijd uit GDTF Share. `applySlots` werkt nu voor alle lampen (nummer in de naam of op volgorde, shake/blackout krijgen hetzelfde plaatje); bij opstarten worden alle bibliotheeklampen zonder `gdtfSlots` nagelopen. CLAUDE.md met werkafspraken.
- 1.1.7: bouwschema-PDF als echte lichttekening (`io/printPlan.js`): kader + titelblok per blad (productie, zaal, schaal, datum, revisies, bladnummer), overzicht met tekeningenlijst, plot zonder raster met hartlijn en positiekaders, lamptekeningen per soort (`topView`/`frontView`, op echte afmetingen, plot 1,4× vergroot, gericht naar focus), letter A/B/C bij meerdere types van dezelfde soort, labels die elkaar ontwijken (`placer`), vooraanzichten met maten vanaf het midden (L/R) en lampen direct aan de truss, 2 trussen per blad, lange tabellen lopen door.
- 1.1.8: bouwschema altijd A4 staand (keuze liggend weg). Eén hoofdplot (totaalplot + plot samengevoegd: maten, decor, adressen). Vooraanzichten: alle trekken onder elkaar op één blad, alleen tekening + gegevens. Fixturelijst per trek (links naar rechts, met kop per trek, daarna vloer/overig). Rustiger voorblad: vier kerncijfers, lampentabel, tekeningenlijst.
- 1.1.9: Ayra Compar Kit JR toegevoegd (exact volgens handleiding v1.0: 4/6/7/18 kanalen, 606 × 97 × 214 mm, 33°), eigen 3D-vorm `shape: bar4` (balk met 4 spotjes, `builders.js`; `shape` gaat via `catalogTypes` mee). Ayra ERO Micro Spot: bundelhoek 12° en tilt 180° volgens handleiding.
- 1.1.10: gobo shake: een shake-stand in het gobowiel (naam met shake/wobble, bv. "Gobo 3 shake", "Gobo 1-7 shake") laat de gobo heen en weer schudden (±14°, 3–9×/s, snelheid uit de waarde binnen de stand). `goboShake()` in `wheels.js`, `out.goboShake` in `dmx.js`, weergave in `fixtureRender.js`.
- 1.1.11: echte gobo's voor de Ayra ERO Micro Spot (Gobo 1–7, ook de shake-standen): nagetekend uit foto's van Floris (projectie op de muur, scheefstand eruit gehaald), strakke SVG's in `public/gobos/Ayra/ero-micro-spot-gobo-N.svg`, gekoppeld in `fixture-catalog.json` (8 en 10 kanalen). Bibliotheekkopieën verversen vanzelf.
- 1.1.12: ERO Micro Spot-gobo's opnieuw als zuivere geometrie (Floris: foto was scheef, echte gobo is gelijk): ronde, even brede ring met 3 gelijke sleuven, gelijke strepen, 8 gelijke spiraalbladen, stippen en ovalen in gelijke ringen, symmetrisch blokjesraster, 3 gelijke trossen. Met een gobo staat de echte three.js-spotlight nu helemaal uit (`dim = 0` in `fixtureRender.js`): geen ronde spot meer achter het gobobeeld.
- 1.1.13: ERO Micro Spot-gobo's weer naar de vormen op Floris' foto's (niet geometrisch/rechthoekig), per foto de scheefstand eruit gehaald (omtrek van het patroon → cirkel, dus geen uitrekking), lijnen gladgemaakt; stippen als echte cirkels, gobo 1 = ronde, even brede ring met 3 gelijke sleuven. Nu zwart op transparant zoals de andere gobo's, zodat ze in de programmer hetzelfde ogen.
- 1.1.14: ERO Micro Spot-gobo's met echte perspectiefcorrectie: de foto's waren in perspectief genomen (stippen aan één kant 1,7× uitgerekt, aan de andere kant niet). Perspectief gemeten op de ronde, gelijke stippen van gobo 4 en 6 (beide foto's gaven hetzelfde) en op alle 7 toegepast; stippen nu rond (1,0–1,1) en even groot.
- 1.1.15: Beginscherm (`src/ui/startScreen.js`): bij opstarten en via Bestand → Beginscherm (⇧⌘O) kies je je show: recente shows (Electron houdt `recente-shows.json` bij in userData, bij openen/opslaan) plus losse .rigview-bestanden in Documenten/Bureaublad, verder waar je was, openen, nieuw, demo. IPC `shows:list/open/forget` (openen alleen voor paden uit die lijst). Compar Kit JR: 4 losse koppen (`heads` uit `builders.js` bar4, extra koppen als `v.subs` in `views.js`), elk met eigen bundel/lichtvlek/gloed en eigen richting (`o.headAim[k] = {pan, tilt}`, paneel ‘Richting per spot’ met Alles recht / Waaier / Om en om; geen richtpunt voor de hele balk). Render per kop via `_updateHead()` in `fixtureRender.js`; `fixtureOutput(obj, t, cell)` neemt bij herhaalde kleurkanalen (18 kanalen: R G B W × 4) het kanaal van die kop.
- 1.1.16: Menu's in de echte Mac-menubalk (`src/app/nativeMenu.js`: dezelfde lijst als ⌘K uit `commands.js` gaat via IPC `menu:set` naar Electron; klik = `run:<id>`; ⌘-toetsen vastgelegd, enkele toetsen alleen getoond; `nat` = tekstbewerking in invoervelden; balk in het venster verborgen via body `native-menu`). Ayra ERO 150BSW (MKII) exact volgens handleiding MKII + Hog-profiel 'Ero 150 20ch' (17 en 20 kanalen, 16 kleurposities); oude geschatte kopieën in Mijn bibliotheek worden bijgewerkt (`refreshCatalogTypes` matcht (≈)-mode op aantal kanalen). Bibliotheek: Ayra/Prolights/Elation officieel GDTF-profiel voorrang (tag 'GDTF officieel', alleen nieuwste revisie); geschatte (≈) RigView-profielen verborgen als er een officieel profiel is (`src/data/officialGdtf.json`, ook offline); afwijkend GDTF verborgen als RigView een exacte versie heeft; label 'geschat' op de rest. Catalogusmodes met minder kanalen dan hun naam (kapotte pixelmodes) worden niet getoond. Generiek: zaal-ledstrips (`shape: 'strip'`, lengte per object `o.length`, paneel 'LED-strip'). Zaal bouwen: balkonpositie nu vanaf de voorrand (was absoluut), zaallicht (downlights-raster, strip onder balkonrand, strips langs zijwanden) automatisch gepatcht.
- 1.1.17: Opslaan-vraag (`confirmDiscard`) in de Mac-app als echt macOS-venster via IPC `app:askSave` (`dialog.showMessageBox`: Opslaan / Annuleer / Niet opslaan); in de browser blijft het eigen venster.
- 1.1.18: Afsluiten vraagt altijd: zonder wijzigingen macOS-vraag 'RigView stoppen?' (IPC `app:askQuit`), met wijzigingen de opslaan-vraag. Bijwerken (`app.exit`) slaat de vraag over.
- 1.1.19: App ondertekend met eigen sleutel 'RigView (lokaal)' (zelfgemaakt certificaat in de login-sleutelhanger van Floris' Mac; `npm run sign:mac`, automatisch na `pack:mac-intel`). Zo blijft macOS-toestemming (map Documenten) bewaard na updates. Andere Mac: sleutel ontbreekt → bouwen faalt bij ondertekenen.
- 1.1.20: Beginscherm als eigen klein venster (`start.html` + `src/startWindow.js`, tweede vite-ingang). Het grote venster start verborgen (`show:false`) en komt pas na de keuze; keuze via IPC `start:choose` → `start:choice` → `startScreen.runChoice` (wachtrij `start:ready` als het grote venster nog laadt). Venster dicht/Esc = verder waar je was. Bestand → Beginscherm opent hetzelfde kleine venster (`start:open`). Herstelde sessie die nooit als bestand is opgeslagen telt als niet-opgeslagen (vraag bij nieuwe show/afsluiten); oorzaak van een verloren show.
- 1.1.21: Mijn bibliotheek: één ERO 150BSW (MKII) met 17 en 20 kanalen. `refreshCatalogTypes` zet ook de modelnaam gelijk aan de catalogus; een GDTF-download van een lamp waarvan RigView een exact profiel in Mijn bibliotheek heeft, wordt niet dubbel getoond (behalve als hij in het ontwerp gebruikt wordt). Handleiding, Hog-profiel en GDTF hebben geen gobo-afbeeldingen voor de ERO 150BSW; de oude geschatte versie had algemene voorbeeld-gobo's.
- 1.1.22: Scherper beeld op het Retina-scherm van de Mac (hogere resolutie op lage kwaliteit + FXAA-randgladding) en gobo's scherper (1024 px, mipmaps, juiste LOD in de vloer-/wandprojectie). ERO 150BSW: dubbele oude bibliotheekmodi worden opgeruimd (`refreshCatalogTypes`), en eigen gobo-afbeeldingen voor beide wielen, overgetrokken uit de Bax Music-demovideo (`scripts/ero-gobos/`, `public/gobos/Ayra/ero-150bsw-*.metal.svg`; `.metal.svg` = zwart is altijd metaal). Vast wiel: GDTF-namen Beam 1/4–4/4, Bio, Radial shard (Gobo 7 niet in de video).
- 1.1.23: `.metal.svg`-gobo's: alles buiten de opening telt als metaal (geen dun lichtrandje meer rond de ERO-gobo's).
- 1.1.24: gobo's die als metaal getekend zijn (ook GDTF/QLC): alles buiten de getekende schijf telt als metaal; de straal wordt per afbeelding gemeten. Geen dun lichtrandje meer rond de gobo.
- 1.1.25: Eigenschappen-paneel toont bovenaan de echte lampnaam (merk + model + mode, bv. "CLF Lighting Hercules · 12 channel · 12 kanalen") in plaats van alleen de soort ("LED par"). Nieuw: scripts/zalen-vestzak-kampen.mjs bouwt een tourzaal (Vestzaktheater Kampen) als .rigview-bestand.
- 1.1.26: maatlabels (bouwstand) van verwijderde objecten bleven op het scherm staan, ook na het openen van een andere show; ze worden nu opgeruimd (_disposeView). Vestzak-bouwscript: zwarte box met gordijnen, tribune 10 rijen x 6+6.
- 1.1.27: zelfde soort lamp op precies hetzelfde adres = parallel (bv. 3 zaallampen op 1 dimmerkanaal) en geen adresconflict meer (patchConflicts). Gedeeltelijke overlap blijft een conflict.
- 1.1.28: nieuwe fixture Generic LED bar 8 cell RGBW (32 kan.): 24 leds, 8 cellen × 3 leds, kanaal 1–4 = cel 1 … 29–32 = cel 8. Nieuwe vorm 'pixbar' (type.cells / ledsPerCell): elke cel is een eigen lichtbron met eigen kleur en bundel; de cellen delen de richting van de balk, lichtstroom wordt over de cellen verdeeld.
- 1.1.29: Bouwen-stand gebruiksvriendelijker (`three/buildMode.js`). Eigen helderheid (`buildBrightness`, 30–300 %) en achtergrond (`buildBg`: donker/grijs/licht, standaard grijs) los van het werklicht in Stage: schuif + knoppen linksboven in Bouwen en in Instellingen → Weergave; extra omgevingslicht zodat truss en lampen niet zwart zijn. Meetlat: klikt vast op lampen en truss-uiteinden/-midden (⌥ = los), ⇧ = recht meten, hulplijnen vloer/hoogte, metingen blijven staan (meerdere, × per meting), Esc stopt / wist; hintbalk bovenin. Verplaatsen: info-label tijdens slepen (positie, verschoven afstand; lamp op truss: m vanaf links/rechts), stippellijn vanaf het beginpunt. Lampen aan een truss schuiven alleen langs de truss (één pijl, blijft binnen de lengte), ook bij meerdere lampen op dezelfde truss. Pijltjes: rasterstap (⇧ ×10), lamp op truss alleen ← → langs de truss, positie-label verschijnt even.
- 1.1.30: zes verbeteringen.
  - Testronde: `npm test` (snelle tests zonder browser, `test/unit.test.mjs`) en `npm run test:e2e` (`test/e2e.mjs`: echte browser via Playwright; app, cel-balken, opname, patch-check, MVR, tourboek, invul-patchlijst als foto en PDF inlezen; screenshots in `test/out/`).
  - DMX opnemen/afspelen: `core/dmxRecorder.js` (alleen gewijzigde frames, bestand `.rvdmx` = gzip), venster Opname (`ui/livePanels.js`). `dmx.js` heeft `tap` (record/block): tijdens afspelen wordt live DMX genegeerd.
  - Live patch-check: `core/patchCheck.js` (`analyzePatch`: lamp krijgt data / geen data / universe ontbreekt / niet gepatcht, data zonder lamp, onbekende universes), venster Patch-check.
  - MVR: `io/mvr.js` (assen three ↔ MVR, matrix, adres, blok-GDTF voor truss/decor, lezen) + `app/actions/mvr.js` (import met GDTF uit de zip, anders bibliotheek op naam, anders generiek; RigView-typeId in UserData voor exacte terugweg). Menu Bestand.
  - Tour: 1 main + extra zalen. Tourboek (`printTourBook`): volledig bouwschema van de main + paklijst over alle zalen (Mee = hoogste aantal) + per extra zaal een blad met verschillen om af te vinken. Invul-patchlijst (`printPatchForm`, `io/patchForm.js`): A4 met hoekblokjes, 24-bits code (lijst + blad) en rondjes OK/Weg/universe/adres; lijst wordt bewaard in `doc.patchForms`. Inscannen (`app/actions/scanPatch.js`): PDF (pdfjs-dist, zonder worker) of foto, homografie via de hoekblokjes, voorstel per lamp, toepassen na akkoord.
  - Cel-lampen: `library.autoCells()` maakt van elke led-bar met herhaalde kleurkanalen een 'pixbar' met zoveel cellen (GDTF, OFL, QLC+), toegepast in `rebuildTypes`.
- 1.1.31: Lampen positioneren. Balken (`aimsTiltOnly()` in `core/library.js`: led-bar, pixbar, strip, bar4) richten alleen met tilt: richtpunt/Richten op klik kantelt de balk rond zijn lengteas (pan 0, `aimAngles(..., { tiltOnly })`), Eigenschappen heeft een Tilt-veld (°); het draai-gereedschap toont bij balken op een truss alleen de kantelring. Lamp direct slepen met Verplaatsen (W): pak de lamp vast en sleep langs de truss (rasterstap, binnen de lengte, andere geselecteerde lampen op dezelfde truss schuiven mee), naar een andere truss (verhangen), of een losse lamp horizontaal op zijn eigen hoogte; boven een lege plek blijft een hangende lamp hangen. Slepen op een lege plek draait de camera. Eigenschappen: 'Vanaf links' / 'Vanaf rechts' (m) voor lampen op een truss.
- 1.1.32: Lampen slepen verder verbeterd (getest in de ingepakte app). Hangende lamp volgt de muis langs zijn eigen truss (`_alongRig`), ook als je hem onder de truss vastpakt; een truss die ervoor/erachter in beeld staat telt niet zolang de muis bij de eigen truss blijft (`_nearRig` < 45 px); verhangen alleen als je boven een andere truss loslaat, eroverheen en terug = terug op de eigen truss. Een niet-geselecteerde lamp vastpakken gaat voor de pijl van de geselecteerde lamp. Boven/voor/zij-aanzicht: klikken/slepen op trussen en lampen werkte niet (ortho-straal begon midden in beeld, `raycaster.far` bleef op 60 van de bundels): `setFromCamera` in `viewport.js` gecorrigeerd. Lampnummer vastpakken en slepen verplaatst de lamp.
- 1.1.33: Vastlopen en sneltoetsen. GDTF Share-login gebruikt geen macOS-sleutelhanger meer (`safeStorage` gaf bij opstarten een sleutelhangervraag die het hoofdproces blokkeerde): `electron/fixtureSources.cjs` versleutelt met AES-256-GCM, sleutel in `userData/rigview-local.key`, login in `userData/gdtf-share-login.json` (beide 0600); het oude `gdtf-share.bin` wordt niet meer gelezen (eenmalig opnieuw inloggen). Sneltoetsen: alleen echte tekstvelden blokkeren toetsen (`keyboard.js`), een schuifje (range) niet meer; helderheid-schuif geeft na loslaten de focus terug. Mac-menu: enkele toetsen zonder modifier (`registerAccelerator: false`) staan alleen nog als tekst in het menulabel (`macKeysInLabel` in `main.cjs`), zodat ze niet dubbel vuren. Bouwen: maten op de vloer (`_updateFloorDims` in `buildMode.js`): breedte/diepte van het podium, hartlijn, per truss een projectie op de vloer en de afstand vanaf de voorrand. LED-balk: modelschaal van balken op de breedte van de kop (niet van de beugel), dus 1 m = 1 m; gloed per cel kleiner (`glowR`) zodat de 24 leds los zichtbaar zijn.
- 1.1.34: Maten op de vloer leesbaar (getest met een indeling met 6 roedes op 0,80 m en zijbuizen). Dwarse trussen: één maatketting links naast alles met voorrand, per truss de afstand ('op de voorrand' bij 0, 'vóór' voor de voorrand) en de achterrand van het toneel (= diepte; de losse diepte-maat is weg). Trussen in de diepte (zijbuizen, |richting.z| > 0,7): afstand tot de hartlijn, bij hun achterste uiteinde. `_declutterFloorDims()` (aangeroepen in `viewport.render()` na de labelrenderer) schuift vloermaten en truss-/toneellabels in beeld uit elkaar met CSS `translate` (los van de `transform` van CSS2D): eerst omlaag tot net onder het label dat in de weg zit, anders omhoog, anders half doorzichtig.
- 1.1.35: Instrumenten en podiumspullen. Nieuw objecttype `prop` met `style` (`core/props.js`: vleugel met open klep, piano, keyboard, kruk, gitaren/bas op standaard, drumstel, zangmicrofoon, hengelstatief, wedge, versterker, DI, 230V, lessenaar, lichttafel), 3D in `three/props.js`, bibliotheekgroepen Instrumenten / Geluid / Podiumspullen, rechtsklikmenu 'Instrument of podiumspullen'. Persoon zittend (`person` met `style: 'sit'`). PDF: onderdeel Podiumplan (`podiumSvg`, tekens in `io/propPlan.js`) met nummers en lijst (vanaf midden / achter voorrand); op de plot staan de spullen licht op de achtergrond. In Bouwen tonen props alleen een label als ze geselecteerd zijn. MVR: props gaan mee als blok.
- 1.1.35: Alles in één map: `~/Documents/rigview` met Shows, Bouwschemas, Exports, Back-ups en Updates (`electron/folders.cjs`). Opslaan-vensters openen meteen in de juiste map, beginscherm zoekt in Shows (ook één submap diep). Oude losse mappen verhuizen eenmalig bij de eerste start. Van de updates blijven de nieuwste 3 bewaard, de rest gaat naar de prullenmand.
- 1.1.36: Bouwschema afdrukken: alle bladen staan altijd aan (plot en podiumplan incluis); een uitgezet blad geldt alleen voor die ene PDF (`printPlan`, geen voorkeur `print` meer).
- 1.1.37: Bouwschema leesbaar gemaakt. Lichtplot (`io/plots.js` → `lightPlot`): alleen toneel, trussen met lampen en vloerlampen bepalen de schaal (zaallicht, tribune en wanden niet meer), dus Kampen gaat van 1:200 naar 1:50; lamp = gekleurde schijf met nummer op de truss, adres ernaast, schuift met hulplijn opzij als het niet past; eronder per truss welke lampen er hangen (lange lijst = eigen blad 'Lampen per truss'). Podiumplan (`stagePlan`): stijl van een podiumtekening met namen in plaats van nummers, legenda en aantallen; maten op eigen blad 'Podium: maten'; kleine blokken (pedalboard) doen mee. Vooraanzichten noemen de lamptypes per truss. Alle teksten en tabellen groter, titelblok één smalle rij (revisietabel weg).
- 1.1.38: Patch snel aanpassen (`ui/bottom.js`, venster Patch): invulvakjes zichtbaar, Enter/↓ = volgende lamp, ⇧Enter/↑ = vorige, Esc = terug; '2.101' werkt in Universe én Adres; einde, status en conflicten lopen tijdens het typen mee; ongeldige invoer wordt geweigerd; knop Bouwschema (PDF) in het venster. `Bouw RigView.command`: bouwen met één dubbelklik.
- 1.1.39: Netwerk per programma (`electron/netprofile.cjs`, GELIJK aan `netprofile.cjs` in ShowCue). RigView zet de netwerkkabel bij het openen op 10.0.0.2 / 255.0.0.0 (tab Netwerk: aan te passen), kijkt elke 2 s of het nog klopt en herstelt het. ShowCue doet hetzelfde met 172.31.0.2. Laatst geopend heeft het netwerk (gedeelde map `~/Library/Application Support/ShowCue-RigView`); is ShowCue met de tafel verbonden, dan vraagt RigView eerst. Wifi wordt nooit aangepast. In dev (niet ingepakt) staat het uit.
- 1.1.40: Moving heads. Motorbeweging (`core/motion.js`): pan/tilt trekken op, draaien met een maximumsnelheid en remmen af in plaats van te springen; tijd voor de hele slag per type (`panTime`/`tiltTime`, uit GDTF RealFade of fixture-editor, anders 2,5 s / 1,5 s = schatting), instellingen `motorFlow`/`motorSpeed` (Algemeen); in Bouwen meteen op de plek. Startpositie per lamp (`homePan`/`homeTilt`, tafelgraden, = Default op de Hog): geldt zonder DMX en als alle kanalen van de lamp op 0 staan (niet meer tegen de eindstand). Verschuiving (`panOffset`/`tiltOffset`, = Offset op de Hog) en omkeren gelden ook met DMX (`deskToStage`/`stageToDesk` in `core/dmx.js`). Blok 'Pan / tilt' in Eigenschappen, ook voor meerdere lampen; Programmer-schuiven lopen over het echte bereik. Netwerkkaart automatisch (`electron/dmx.cjs`): iface 0.0.0.0 = sACN op alle bruikbare kaarten, elke seconde nagekeken; `pickCard` toont de kaart waar de DMX op binnenkomt; een vaste keuze die niet meer bestaat wordt vanzelf automatisch.
