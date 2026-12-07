// Maakt src/data/ofl-catalog.json uit een lokale kopie van de Open Fixture Library.
// Gebruik: node scripts/build-ofl-catalog.mjs <pad-naar-open-fixture-library>
// Zo zitten alle ±700 fixtures ín de app en werkt zoeken ook zonder internet.
import fs from 'fs';
import path from 'path';

const root = process.argv[2];
if (!root) { console.error('Geef het pad naar de open-fixture-library map op'); process.exit(1); }
const dir = path.join(root, 'fixtures');
const mans = JSON.parse(fs.readFileSync(path.join(dir, 'manufacturers.json'), 'utf8'));
const read = (rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));

const fixtures = [];
for (const man of fs.readdirSync(dir)) {
  if (!fs.statSync(path.join(dir, man)).isDirectory()) continue;
  for (const f of fs.readdirSync(path.join(dir, man))) {
    if (!f.endsWith('.json')) continue;
    let data = read(`${man}/${f}`);
    let realMan = man;
    if (data.redirectTo) {
      const target = `${data.redirectTo}.json`;
      if (!fs.existsSync(path.join(dir, target))) continue;
      realMan = data.redirectTo.split('/')[0];
      const name = data.name;
      data = read(target);
      data = { ...data, name: name || data.name };
    }
    delete data.$schema; delete data.meta; delete data.links; delete data.rdm; delete data.comment; delete data.helpWanted;
    fixtures.push({
      path: `fixtures/${man}/${f}`, man, key: f.replace(/\.json$/, ''),
      manufacturer: mans[man]?.name || man, realManufacturer: mans[realMan]?.name || realMan,
      name: data.name, categories: data.categories || [], modes: (data.modes || []).length, data,
    });
  }
}
fixtures.sort((a, b) => (a.manufacturer + a.name).localeCompare(b.manufacturer + b.name));
const out = { source: 'Open Fixture Library (open-fixture-library.org)', builtAt: new Date().toISOString(), count: fixtures.length, fixtures };
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'src', 'data', 'ofl-catalog.json'), JSON.stringify(out));
console.log(`${fixtures.length} fixtures geschreven`);
