// RigView – de ingebouwde fixturebibliotheek (± 2200 fixtures uit QLC+ en Open Fixture Library).
// Wordt pas geladen als je gaat zoeken; daarna maakt catalogTypes() er RigView-fixturetypes van.

let catalog = null;
let loading = null;

export async function loadFixtureCatalog() {
  if (catalog) return catalog;
  if (!loading) loading = Promise.all([import('../data/fixture-catalog.json'), import('../data/extraFixtures.js')]).then(([m, x]) => {
    // modes met minder kanalen dan hun naam zegt (pixel-/matrixmodes die de bron niet uitgeschreven heeft,
    // bv. Sixbar 1000 '36ch' met 1 kanaal) zijn kapot: de footprint klopt dan niet. Die tonen we niet.
    const ok = (md) => { const n = /(\d+)\s*(?:-\s*)?(?:ch|kan|channel|kanal)/i.exec(md.name); return !n || md.channels.length >= +n[1]; };
    const base = m.default.fixtures.map((f) => (f.modes.every(ok) ? f : { ...f, modes: f.modes.filter(ok) })).filter((f) => f.modes.length);
    catalog = { ...m.default, fixtures: [...base, ...x.EXTRA_FIXTURES] };
    catalog.count = catalog.fixtures.length;
    catalog.byId = new Map(catalog.fixtures.map((f) => [f.id, f]));
    return catalog;
  });
  return loading;
}
export const fixtureCatalog = () => catalog;

const DEFAULT_BEAM = { house: [60, 60], flood: [100, 100], 'moving-spot': [12, 30], 'moving-wash': [10, 50], 'moving-beam': [2, 4], par: [25, 25], 'led-par': [25, 25], profile: [26, 26], fresnel: [40, 40], 'led-bar': [60, 60], blinder: [60, 60], strobe: [90, 90] };
const EDGE = { house: 0.8, flood: 0.95, 'moving-spot': 0.08, 'moving-beam': 0.03, profile: 0.08, 'moving-wash': 0.6, par: 0.5, 'led-par': 0.55, fresnel: 0.7, 'led-bar': 0.85, blinder: 0.9, strobe: 1 };

// Lichtstroom schatten als de bibliotheek die niet weet (op basis van vermogen en soort lamp)
function estimateLumens(p, kind) {
  if (p.lumens > 0) return p.lumens;
  const w = p.power || 0;
  const led = /led/i.test(p.lamp || '') || /led/.test(kind);
  if (w > 0) return Math.round(Math.min(60000, w * (led ? 35 : 45)));
  return { 'moving-spot': 9000, 'moving-wash': 8000, 'moving-beam': 6000, 'led-bar': 3000, blinder: 8000, strobe: 10000 }[kind] || 3000;
}

export function catalogTypes(entry) {
  const p = entry.physical || {};
  const kind = entry.kind;
  const dft = DEFAULT_BEAM[kind] || [25, 25];
  const lumens = estimateLumens(p, kind);
  return entry.modes.map((m) => {
    let bMin = m.beam?.min ?? (p.lensMin > 0 ? p.lensMin : dft[0]);
    let bMax = m.beam?.max ?? (p.lensMax > 0 ? p.lensMax : Math.max(bMin, dft[1]));
    if (bMax < bMin) [bMin, bMax] = [bMax, bMin];
    return {
      id: `cat-${entry.id}-${m.name}`.replace(/[^\w-]+/g, '_'),
      name: `${entry.name} · ${m.name}`,
      manufacturer: entry.manufacturer,
      kind,
      beam: { min: bMin, max: bMax },
      lumens,
      cct: p.cct || 6500,
      pan: p.panMax || 540,
      tilt: p.tiltMax || 270,
      zoomInvert: !!m.zoomInvert,
      edge: EDGE[kind] ?? 0.4,
      shutterMap: m.shutterMap,
      wheel: m.wheel,
      gobo: m.gobo,
      gobo2: m.gobo2,
      prismMap: m.prismMap,
      frostFrom: m.frostFrom,
      goboRotMode: m.goboRotMode,
      prismSpin: m.prismSpin,
      goboRotMap: m.goboRotMap,
      goboRotFnMap: m.goboRotFnMap,
      prismRotMap: m.prismRotMap,
      exact: m.exact || undefined,
      channels: m.channels.map(([attr, label]) => ({ attr, label })),
      physical: { width: p.width, height: p.height, depth: p.depth, weight: p.weight, power: p.power, lumens: p.lumens || null, lamp: p.lamp },
      shape: entry.shape || undefined,
      source: entry.source,
      catalog: { id: entry.id, mode: m.name },
    };
  });
}
