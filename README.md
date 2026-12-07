# RigView – fase 1

Je eigen 3D-lichtontwerp- en visualisatie-app voor de Mac. Je bouwt een toneel met trussen en fixtures, patcht ze, en ziet ze live bewegen vanaf je HedgeHog 4 via Art-Net (of sACN).

---

## Installeren

### Optie A – kant-en-klare app (makkelijkst)

1. Pak `RigView-mac-AppleSilicon.zip` uit (voor een Mac met M1/M2/M3/M4-chip). Heb je een oudere Mac met Intel-chip, pak dan `RigView-mac-Intel.zip`.
   *Weet je niet welke chip je hebt? Klik op het Apple-logo  linksboven → "Over deze Mac". Bij "Chip" staat Apple M… (Apple Silicon) of bij "Processor" staat Intel.*
2. Sleep **RigView.app** naar je map **Programma's**.
3. De app is niet bij Apple geregistreerd, dus macOS blokkeert hem de eerste keer. Zo los je dat op:
   - Open de app **Terminal** (Spotlight: ⌘ + spatie, typ "Terminal").
   - Plak deze regel en druk op Enter:
     ```
     xattr -cr /Applications/RigView.app
     ```
   - Open RigView nu gewoon met dubbelklik.
4. De eerste keer vraagt macOS of RigView verbinding mag maken met apparaten in je lokale netwerk. Klik op **Sta toe**, anders komt er geen Art-Net binnen.

### Optie B – vanuit de broncode (voor als je zelf wilt aanpassen)

1. Installeer **Node.js** (de LTS-versie) via https://nodejs.org.
2. Pak `RigView-broncode.zip` uit, bijvoorbeeld in je map Documenten.
3. Open Terminal en typ (pas het pad aan):
   ```
   cd ~/Documents/rigview
   npm install
   npm start
   ```
4. Zelf een .app maken: `npm run pack:mac` (Apple Silicon) of `npm run pack:mac-intel` (Intel). De app staat daarna in de map `release`.

---

## Koppelen met je HedgeHog 4

1. Verbind de **FixtureNet**-poort van de HedgeHog met je Mac (direct met een netwerkkabel of via een switch). Een USB-C-naar-ethernet-adapter werkt prima.
2. Geef je Mac een vast IP-adres in hetzelfde bereik als de Hog:
   Systeeminstellingen → Netwerk → je ethernet-adapter → Details → TCP/IP → "Handmatig".
   Voorbeeld: console op `10.0.0.1`, Mac op `10.0.0.20`, subnetmasker `255.0.0.0`.
3. Op de Hog: **Setup → Network** → kies de **DP8000** → **Settings** → tab **Art-Net Outputs**. Zet de universes die je gebruikt aan (broadcast, of unicast naar het IP van je Mac).
4. In RigView: tab **Netwerk** (onderaan). Art-Net staat standaard aan. Kies eventueel de juiste netwerkkaart.
5. Patch in RigView dezelfde universe en adressen als op de Hog. Rechtsboven wordt de status groen ("Live") zodra er data binnenkomt. In de **DMX-monitor** zie je alle 512 kanalen per universe.

**Universe-nummering:** de Hog begint Art-Net bij universe 0. Standaard is in RigView "Art-Net universe 0 = universe 1" aangevinkt (tab Netwerk). Komt alles één universe verkeerd binnen? Zet dat vinkje dan uit.

---

## Werken met RigView

| Wat | Hoe |
|---|---|
| Iets toevoegen | Sleep uit **Bibliotheek** naar de 3D-weergave (of dubbelklik) |
| Fixture ophangen | Sleep hem op een truss of trekstang; hij hangt er direct aan en krijgt een nummer en adres |
| Hele truss vullen | Selecteer de truss → **Vul met fixtures** |
| Verplaatsen / draaien | **W** / **E**, of typ de waarden rechts in. Velden kunnen rekenen: `2+0,5` |
| Lampen richten | Selecteer conventionele fixtures → **A** (of "Klik om te richten") → klik op het toneel |
| Meerdere selecteren | ⇧-klik, of **⌘ + slepen** voor een rechthoek |
| Aanzichten | **1** 3D · **2** boven (plot) · **3** voor · **4** zij |
| Zonder console testen | **Programmer** → stel intensiteit/kleur/pan/tilt in, of start het **Testpatroon** |
| Stage / Bouwen | Bovenaan wisselen (of Tab). **Bouwen** = droog beeld met lengtes, hoogtes en richtlijnen; **Stage** = licht, haze en bundels |
| Meten | **M** (of "Meten" linksboven), klik twee punten. Esc wist |
| Instellingen | Knop rechtsboven (⌘,): haze, werklicht, kwaliteit, raster, labels, maten, netwerk |
| Officiële fixtures (GDTF) | Download het .gdtf-bestand op gdtf-share.com (gratis account) en sleep het op RigView, of klik **GDTF** in de bibliotheek. Elke DMX-mode wordt een eigen type in **Mijn bibliotheek** |
| Eigen fixture (bv. uKing) | **Fixture-editor** → Nieuw, of kopieer een generieke fixture. Met "Plak kanaallijst" plak je de DMX-tabel uit de handleiding |
| Patchlijst | Tab **Patch** → typ `2.101` in de kolom Universe = universe 2 adres 101. Conflicten worden rood |
| Opslaan | ⌘S → `.rigview`-bestand. Je laatste sessie wordt ook automatisch bewaard |
| Screenshot | Camera-knopje linksboven in de 3D-weergave |

**Mijn bibliotheek** staat op je Mac en is in elk ontwerp beschikbaar. Gebruikte fixtures worden ook in het ontwerpbestand zelf bewaard, zodat het bestand op een andere Mac gewoon opent.

**Ontwerplicht** (in Instellingen): als dit aan staat, branden fixtures zonder live DMX op hun previewstand. Zo zie je je ontwerp ook zonder console.

**Kwaliteit** (in Instellingen): "Mooi" geeft schaduwen en de meeste lichtval. Wordt het traag, kies dan "Gemiddeld" of "Snel".

---

## Wat komt hierna (volgende fases)

- **Fase 2 – GDTF** ✔ officiële fixturebestanden importeren (gedaan).
- **Fase 3 – Zalen**: theaterplots inladen (MVR, glTF/OBJ, DWG-export), gobo's, betere haze.
- **Fase 4 – Tourmodus**: één masterrig met per theater een eigen versie, verschillen-overzicht en plot/patch-PDF.

## Testen zonder console

`npm run test:artnet` stuurt een test-Art-Net-signaal naar je eigen Mac (universe 0 → in RigView universe 1).
