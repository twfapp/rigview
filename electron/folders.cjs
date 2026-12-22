// RigView – alle mappen op één plek: alles staat in ~/Documents/rigview, verdeeld over submappen.
// Nieuwe soort bestand? Hier een map toevoegen, en ook in .gitignore en --ignore (package.json) zetten.
const path = require('path');
const fs = require('fs');
const os = require('os');

function makeFolders(home = os.homedir()) {
  const docs = path.join(home, 'Documents');
  const root = path.join(docs, 'rigview');
  const dirs = {
    shows: path.join(root, 'Shows'),
    plots: path.join(root, 'Bouwschemas'),
    exports: path.join(root, 'Exports'),
    backups: path.join(root, 'Back-ups'),
    updates: path.join(root, 'Updates'),
  };
  const oldBackups = path.join(home, 'RigView-backups');
  const oldUpdates = path.join(home, 'RigView-updates');

  const ensure = (dir) => { try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* geen toegang */ } return dir; };
  // voorstel voor een opslaan-venster: juiste map + nette bestandsnaam
  const suggest = (dir, name) => path.join(ensure(dir), String(name || 'Ontwerp').replace(/[/:\\]/g, '-'));

  // Map verplaatsen of samenvoegen. Overschrijft nooit iets: bij dezelfde naam blijft het bestand staan waar het stond.
  function moveInto(src, dst) {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      const a = path.join(src, e.name), b = path.join(dst, e.name);
      if (e.name === '.DS_Store') { fs.rmSync(a, { force: true }); continue; }
      if (!fs.existsSync(b)) fs.renameSync(a, b);
      else if (e.isDirectory() && fs.statSync(b).isDirectory()) moveInto(a, b);
    }
    try { fs.rmdirSync(src); } catch (e) { /* niet leeg: laten staan */ }
  }

  // Eénmalig: oude losse plekken (t/m 1.1.34) naar de nieuwe mappen. Daarna bestaan de oude mappen niet meer.
  function migrate() {
    if (!fs.existsSync(oldBackups) && !fs.existsSync(oldUpdates)) return false;
    const safe = (fn) => { try { fn(); } catch (e) { console.error('verhuizen', e); } };
    safe(() => moveInto(path.join(oldUpdates, '_to_delete'), path.join(root, '_to_delete')));
    safe(() => moveInto(oldUpdates, dirs.updates));
    safe(() => moveInto(oldBackups, dirs.backups));
    safe(() => {
      for (const f of fs.readdirSync(docs)) {
        const dir = /\.rigview$/i.test(f) ? dirs.shows : / - bouwschema\.pdf$/i.test(f) ? dirs.plots : null;
        if (dir && !fs.existsSync(path.join(ensure(dir), f))) fs.renameSync(path.join(docs, f), path.join(dir, f));
      }
    });
    return true;
  }

  // Oud pad (los in Documenten) → nieuw pad in Shows, als de show daarheen verhuisd is
  function resolveShow(p) {
    if (!p || path.dirname(p) !== docs || fs.existsSync(p)) return p;
    const n = path.join(dirs.shows, path.basename(p));
    return fs.existsSync(n) ? n : p;
  }

  // Alle shows: in Shows (ook één submap diep, bv. per artiest) en wat nog los in Documenten / op het bureaublad staat
  function listShows() {
    const out = [];
    const scan = (dir, deep) => {
      let l = []; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      for (const e of l) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (deep) scan(p, false); } else if (/\.rigview$/i.test(e.name)) out.push(p);
      }
    };
    scan(dirs.shows, true); scan(docs, false); scan(path.join(home, 'Desktop'), false);
    return out;
  }

  return { root, ...dirs, ensure, suggest, moveInto, migrate, resolveShow, listShows };
}

module.exports = { ...makeFolders(), makeFolders };
