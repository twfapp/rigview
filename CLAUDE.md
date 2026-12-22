# RigView – werkafspraken

Capture-achtige visualizer voor de Mac (Electron + Vite + three.js), gemaakt voor Floris (lichttechnicus, Hog 4 / HedgeHog 4, Intel MacBook).
Architectuur en versiegeschiedenis: zie `ARCHITECTUUR.md` (bij elke versie een regel toevoegen).

## Communicatie
- Altijd Nederlands, kort en direct. Instructies stap voor stap.

## Vaste regels voor fixtures
- **Gobo's en kleuren komen altijd uit GDTF Share** (afbeeldingen/kleuren van de fabrikant). Nooit zelf gobo's tekenen of verzinnen.
  - Mechanisme: `src/app/actions/realModels.js` → `fetchRealModel` / `upgradeRealModelWheels` haalt het GDTF-bestand, `parseGdtf` geeft `wheelSlots`,
    `applySlots` zet die per slotnummer (of op volgorde) in de wielen van het type (`gdtfSlots`).
  - Standaard-gobo's (`goboWords.json`, std-plaatjes) zijn alleen een noodoplossing als er geen GDTF-bestand is.
- **Wij doen alleen de kanaalindeling en DMX-bereiken** (kanaal 1 = dit, kanaal 2 = dat), bij voorkeur exact uit de handleiding of de Hog-bibliotheek (ETC Fixture Library Hub).
  - Exacte handgemaakte profielen staan in `src/data/extraFixtures.js` met `exact: true` (bv. Prolights Luma 1500SH, Ayra ERO 150BSW, Ayra Compar Kit JR).
  - Modes met `(≈)` in de naam zijn geschat. Twijfel je of een indeling klopt: nalopen met de handleiding / Hog-bibliotheek en `exact: true` zetten.
  - 37-kanaals Luma = Hog-indeling (dimmer kanaal 8). De Hog is leidend.

## Bouwen en uitleveren
- Bouwen: `npx vite build`; Mac-app: `npm run pack:mac-intel`.
- Zip: `cd release/RigView-darwin-x64 && zip -qry ../RigView-X.Y.Z-x64.zip RigView.app`.
- Versie ophogen in `package.json`, regel in `ARCHITECTUUR.md`, commit + push naar `main`.
- **Alleen 1.1.35 (eenmalig):** die zip moet nog naar de oude map `~/RigView-updates/`, want de geïnstalleerde 1.1.34 kijkt alleen daar. 1.1.35 verhuist bij de eerste start zelf alles naar `~/Documents/rigview`. Daarna deze regel weghalen.
- De zip gaat naar `~/Documents/rigview/Updates/` op de Mac; de app installeert hem bij herstart (oude zips → `geinstalleerd/`).

## Testen
- `npm test` (snel, zonder browser) en `npm run test:e2e` (volledige ronde in Chromium, eenmalig `npx playwright install chromium`). Draai beide vóór elke uitlevering.
- Playwright + swiftshader tegen `vite preview` (:5299) of dev (:5300). Na wijzigingen de dev-server herstarten.

## Mappen (vaste afspraak: niets los op de Mac)
- Alles staat in `~/Documents/rigview`: `Shows/`, `Bouwschemas/`, `Exports/`, `Back-ups/`, `Updates/`. Paden staan alleen in `electron/folders.cjs`.
- Dit zijn Floris' eigen bestanden: niet in git en niet in de app-bundel (`--ignore` in `package.json`). Nooit `git clean -x` draaien.
