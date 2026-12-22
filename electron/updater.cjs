// RigView – zelf-updater.
// Claude zet nieuwe versies als zip in ~/Documents/rigview/Updates (bijv. RigView-0.3.0-x64.zip).
// De app ziet dat, pakt de zip uit met ditto, vervangt zichzelf en start opnieuw op.
// Geen Terminal-commando's meer nodig: wat de app zelf downloadt/kopieert krijgt geen quarantaine,
// en het script haalt die voor de zekerheid toch weg.
const { app, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync, spawn } = require('child_process');

const UPDATE_DIR = require('./folders.cjs').updates;
const KEEP = 3; // zoveel geïnstalleerde versies bewaren
const NAME_RE = /^RigView-(\d+)\.(\d+)\.(\d+)-(arm64|x64)\.zip$/i;

function cmp(a, b) { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }
const parseVer = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);

function ensureDir() {
  try { fs.mkdirSync(UPDATE_DIR, { recursive: true }); } catch (e) { /* negeren */ }
  const info = path.join(UPDATE_DIR, 'LEESMIJ.txt');
  if (!fs.existsSync(info)) {
    try { fs.writeFileSync(info, 'Hier zet Claude nieuwe versies van RigView neer. RigView installeert ze zelf.\nJe hoeft hier niets mee te doen.\n'); } catch (e) {}
  }
}

// Zoekt de nieuwste update voor deze Mac (arm64/x64) die nieuwer is dan de huidige versie
function findUpdate() {
  ensureDir();
  const cur = parseVer(app.getVersion());
  let best = null;
  for (const f of fs.readdirSync(UPDATE_DIR)) {
    const m = f.match(NAME_RE);
    if (!m || m[4].toLowerCase() !== process.arch) continue;
    const v = [+m[1], +m[2], +m[3]];
    if (cmp(v, cur) <= 0) continue;
    if (!best || cmp(v, best.v) > 0) best = { v, version: v.join('.'), file: path.join(UPDATE_DIR, f) };
  }
  return best;
}

// Oude versies opruimen: de nieuwste 3 blijven, de rest gaat naar de prullenmand van de Mac
function prune() {
  const cur = parseVer(app.getVersion());
  const old = [];
  for (const dir of [UPDATE_DIR, path.join(UPDATE_DIR, 'geinstalleerd')]) {
    let l = []; try { l = fs.readdirSync(dir); } catch (e) { continue; }
    for (const f of l) {
      const m = f.match(NAME_RE); if (!m) continue;
      const v = [+m[1], +m[2], +m[3]];
      if (cmp(v, cur) <= 0) old.push({ v, file: path.join(dir, f) });
    }
  }
  old.sort((a, b) => cmp(b.v, a.v));
  for (const o of old.slice(KEEP)) shell.trashItem(o.file).catch((e) => console.error('opruimen', e));
}

function appBundlePath() {
  // .../RigView.app/Contents/MacOS/RigView → .../RigView.app
  const p = path.resolve(process.execPath, '..', '..', '..');
  return p.endsWith('.app') ? p : null;
}

// Uitpakken, script klaarzetten dat na afsluiten de app vervangt en opnieuw opent
function install(update) {
  const target = appBundlePath();
  if (process.platform !== 'darwin' || !target || !app.isPackaged) throw new Error('alleen in de geïnstalleerde Mac-app');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rigview-update-'));
  execFileSync('/usr/bin/ditto', ['-x', '-k', update.file, tmp]);
  const found = fs.readdirSync(tmp).find((f) => f.endsWith('.app'));
  if (!found) throw new Error('geen RigView.app in de zip');
  const newApp = path.join(tmp, found);
  const done = path.join(UPDATE_DIR, 'geinstalleerd');
  fs.mkdirSync(done, { recursive: true });
  const script = path.join(tmp, 'install.sh');
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  fs.writeFileSync(script, `#!/bin/bash
# wacht tot RigView gesloten is
while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done
rm -rf ${q(target)}
/usr/bin/ditto ${q(newApp)} ${q(target)}
/usr/bin/xattr -cr ${q(target)} 2>/dev/null
mv -f ${q(update.file)} ${q(path.join(done, path.basename(update.file)))} 2>/dev/null
open ${q(target)}
rm -rf ${q(tmp)}
`, { mode: 0o755 });
  spawn('/bin/bash', [script], { detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
}

module.exports = { UPDATE_DIR, ensureDir, findUpdate, prune, install };
