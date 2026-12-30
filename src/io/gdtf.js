// RigView – GDTF-import (General Device Type Format, DIN SPEC 15800).
// Een .gdtf-bestand is een zip met description.xml. Elke DMX-mode wordt een eigen RigView-fixturetype.
import { unzipSync, strFromU8 } from 'fflate';

// GDTF-attribuut → RigView-functie
const ATTR_MAP = [
  [/^Dimmer$/, 'intensity'],
  [/^Pan$/, 'pan'], [/^Tilt$/, 'tilt'],
  [/^(Shutter\d*|Shutter\d*Strobe.*|StrobeFrequency|StrobeModeShutter|StrobeDuration|StrobeRate)$/, 'shutter'],
  [/^(ColorAdd_R|ColorRGB_Red)$/, 'red'], [/^(ColorAdd_G|ColorRGB_Green)$/, 'green'], [/^(ColorAdd_B|ColorRGB_Blue)$/, 'blue'],
  [/^(ColorAdd_W|ColorAdd_WW|ColorAdd_CW|ColorRGB_White)$/, 'white'], [/^(ColorAdd_A|ColorAdd_RY|ColorRGB_Amber)$/, 'amber'],
  [/^(ColorAdd_L|ColorAdd_GY|ColorAdd_Lime)/, 'lime'], [/^(ColorAdd_UV|ColorRGB_UV)$/, 'uv'],
  [/^ColorSub_C$/, 'cyan'], [/^ColorSub_M$/, 'magenta'], [/^ColorSub_Y$/, 'yellow'],
  [/^(CTO|CTC|CTB|ColorMixMSpeed)$/, 'ctc'],
  [/^Color\d+$/, 'colorWheel'],
  [/^Zoom$/, 'zoom'], [/^Focus\d*$/, 'focus'], [/^Iris$/, 'iris'],
  [/^Gobo\d+$/, 'gobo'], [/^Gobo\d+(Pos|PosRotate|SelectSpin|WheelSpin)$/, 'goboRot'],
  [/^Prism\d*$/, 'prism'], [/^AnimationWheel\d+$/, 'anim'], [/^AnimationSystem\d+$/, 'anim'], [/^AnimationWheel\d+(Pos|PosRotate|SelectSpin|WheelSpin|Mode)$/, 'animRot'], [/^Prism\d+(Pos|PosRotate)$/, 'prismRot'], [/^Frost\d*$/, 'frost'],
  [/^(PanTiltSpeed|PanTiltTime|Speed|EffectsRate)$/, 'speed'],
  [/^(Control\d*|Reset|LampControl|DisplayIntensity|Function)$/, 'control'],
];
const FINE_OF = { intensity: 'intensityFine', pan: 'panFine', tilt: 'tiltFine' };

function mapAttr(name) {
  for (const [re, a] of ATTR_MAP) if (re.test(name)) return a;
  return 'none';
}

// "value/bytes" → 0..255
function dmx8(s) {
  if (!s) return 0;
  const [v, b] = String(s).split('/').map(Number);
  const bytes = b || 1;
  return Math.max(0, Math.min(255, Math.floor(v / Math.pow(256, bytes - 1))));
}

// CIE xyY → sRGB hex
export function xyYToHex(str) {
  const [x, y] = String(str || '0.3127,0.3290,100').split(',').map(Number);
  if (!y) return '#ffffff';
  const Y = 1, X = (x * Y) / y, Z = ((1 - x - y) * Y) / y;
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const m = Math.max(r, g, b, 1e-6);
  [r, g, b] = [r, g, b].map((c) => Math.max(0, c / m));
  const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  return '#' + [r, g, b].map((c) => Math.round(Math.min(1, gam(c)) * 255).toString(16).padStart(2, '0')).join('');
}

const num = (el, a, d = 0) => { const v = parseFloat(el?.getAttribute(a)); return Number.isFinite(v) ? v : d; };
const kids = (el, tag) => (el ? [...el.children].filter((c) => c.tagName === tag) : []);

// Bereikentabel maken uit opeenvolgende startwaarden
function ranges(items) {
  const s = items.slice().sort((a, b) => a.from - b.from);
  return s.map((it, i) => ({ ...it, to: i + 1 < s.length ? Math.max(it.from, s[i + 1].from - 1) : 255 }));
}

export function parseGdtf(arrayBuffer, fileName = '') {
  const files = unzipSync(new Uint8Array(arrayBuffer));
  const descKey = Object.keys(files).find((k) => k.toLowerCase().endsWith('description.xml'));
  if (!descKey) throw new Error('geen description.xml in dit bestand');
  const xml = new DOMParser().parseFromString(strFromU8(files[descKey]), 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('description.xml is ongeldig');
  const ft = xml.querySelector('FixtureType');
  if (!ft) throw new Error('geen FixtureType gevonden');

  const name = ft.getAttribute('LongName') || ft.getAttribute('Name') || fileName.replace(/\.gdtf$/i, '');
  const shortName = ft.getAttribute('Name') || name;
  const manufacturer = ft.getAttribute('Manufacturer') || '';
  const ftId = ft.getAttribute('FixtureTypeID') || `${manufacturer}-${shortName}`;

  // Kleurwielen
  const wheels = {};
  xml.querySelectorAll('Wheels > Wheel').forEach((w) => {
    wheels[w.getAttribute('Name')] = kids(w, 'Slot').map((s) => ({ name: s.getAttribute('Name') || '', color: xyYToHex(s.getAttribute('Color')), media: s.getAttribute('MediaFileName') || '', facets: kids(s, 'Facet').length }));
  });

  // gobo-afbeelding uit het GDTF-bestand halen (als data-URL, alleen kleine bestanden)
  const stem = (k) => k.split('/').pop().replace(/\.(png|svg|jpe?g|bmp)$/i, '').toLowerCase();
  const mediaUrl = (name) => {
    if (!name) return null;
    const want = stem(name);
    const keys = Object.keys(files).filter((k) => /\.(png|svg|jpe?g)$/i.test(k));
    const key = keys.find((k) => /wheels\//i.test(k) && stem(k) === want) || keys.find((k) => stem(k) === want);
    if (!key || files[key].length > 400000) return null;
    const ext = key.split('.').pop().toLowerCase();
    let bin = ''; const f = files[key];
    for (let i = 0; i < f.length; i += 8192) bin += String.fromCharCode.apply(null, f.subarray(i, i + 8192));
    return `data:image/${ext === 'svg' ? 'svg+xml' : /jpe?g/.test(ext) ? 'jpeg' : 'png'};base64,${btoa(bin)}`;
  };

  // Beam (eerste)
  const beamEl = xml.querySelector('Beam');
  const beamAngle = num(beamEl, 'BeamAngle', 25);
  const fieldAngle = num(beamEl, 'FieldAngle', beamAngle);
  const lumens = num(beamEl, 'LuminousFlux', 5000);
  const cct = num(beamEl, 'ColorTemperature', 6000);
  const beamType = beamEl?.getAttribute('BeamType') || 'Wash';
  const rectRatio = num(beamEl, 'RectangleRatio', 1);

  // Fysieke gegevens: afmetingen uit de 3D-modellen, gewicht en vermogen
  const models = [...xml.querySelectorAll('Models > Model')];
  const mx = (a) => Math.max(0, ...models.map((m) => num(m, a, 0)));
  const sumH = models.reduce((t, m) => t + num(m, 'Height', 0), 0);
  const physical = {
    width: Math.round(mx('Width') * 1000) || undefined,
    height: Math.round(Math.min(sumH || mx('Height'), mx('Height') * 3) * 1000) || undefined,
    depth: Math.round(mx('Length') * 1000) || undefined,
    weight: num(xml.querySelector('Properties > Weight'), 'Value', 0) || undefined,
    power: num(xml.querySelector('Properties > PowerConsumption'), 'Value', 0) || num(beamEl, 'PowerConsumption', 0) || undefined,
    lumens: lumens || undefined,
    lamp: beamEl?.getAttribute('LampType') || undefined,
  };

  // Thumbnail (klein, voor de bibliotheek)
  let thumb = null;
  const thumbName = ft.getAttribute('Thumbnail');
  const thumbKey = thumbName && Object.keys(files).find((k) => k.toLowerCase() === `${thumbName.toLowerCase()}.png`);
  if (thumbKey && files[thumbKey].length < 120000) {
    let bin = ''; files[thumbKey].forEach((b) => (bin += String.fromCharCode(b)));
    thumb = `data:image/png;base64,${btoa(bin)}`;
  }

  // 3D-model van de fabrikant: geometrieboom + modelbestanden (glb of 3ds)
  const modelInfo = {};
  xml.querySelectorAll('Models > Model').forEach((m) => {
    modelInfo[m.getAttribute('Name')] = { file: m.getAttribute('File') || '', length: num(m, 'Length', 0), width: num(m, 'Width', 0), height: num(m, 'Height', 0), primitive: m.getAttribute('PrimitiveType') || '' };
  });
  const modelFiles = {};
  const fileFor = (name) => {
    if (!name) return null;
    const keys = Object.keys(files);
    const glb = keys.find((k) => /models\/gltf\//i.test(k) && k.split('/').pop().replace(/\.(glb|gltf)$/i, '') === name);
    const tds = keys.find((k) => /models\/3ds\//i.test(k) && k.split('/').pop().replace(/\.3ds$/i, '') === name);
    const k = glb || tds;
    if (!k || files[k].length > 6e6) return null;
    const key = `${ftId}/${k.split('/').pop()}`.replace(/[^\w./-]+/g, '_');
    modelFiles[key] = files[k];
    return { key, kind: glb ? 'glb' : '3ds' };
  };
  const parseMatrix = (str) => {
    const nums = String(str || '').match(/-?[\d.]+(?:e-?\d+)?/gi)?.map(Number) || [];
    return nums.length >= 12 ? nums.slice(0, 16) : null;
  };
  const walk = (el) => {
    const tag = el.tagName;
    if (!/^(Geometry|Axis|Beam|FilterBeam|FilterColor|FilterGobo|FilterShaper|MediaServerLayer|Display|Inventory|Structure|Support|Magnet|Laser)$/.test(tag)) return null;
    const mi = modelInfo[el.getAttribute('Model')];
    return {
      tag, name: el.getAttribute('Name') || '', matrix: parseMatrix(el.getAttribute('Position')),
      model: mi ? { ...mi, ref: fileFor(mi.file) } : null,
      children: [...el.children].map(walk).filter(Boolean),
    };
  };
  const topGeo = xml.querySelector('Geometries > Geometry');
  const gdtfTree = topGeo ? walk(topGeo) : null;
  const hasModelFiles = Object.keys(modelFiles).length > 0;

  const types = [];
  for (const mode of xml.querySelectorAll('DMXModes > DMXMode')) {
    const modeName = mode.getAttribute('Name') || 'Mode';
    const slots = [];
    let panRange = 540, tiltRange = 270, zoomMin = null, zoomMax = null, zoomInvert = false;
    let shutterMap = null, wheel = null, wheel2 = null, gobo = null, gobo2 = null, prismMap = null;
    const labels = [];
    const time = {}; // RealFade: seconden voor de hele slag, opgegeven door de fabrikant

    for (const ch of mode.querySelectorAll('DMXChannels > DMXChannel')) {
      const brk = parseInt(ch.getAttribute('DMXBreak') || '1', 10);
      const offs = (ch.getAttribute('Offset') || '').split(',').map((v) => parseInt(v, 10)).filter((v) => v > 0);
      if (!offs.length || (brk !== 1 && !Number.isNaN(brk))) continue; // virtuele kanalen en extra breaks overslaan
      const lc = ch.querySelector('LogicalChannel');
      const gAttr = lc?.getAttribute('Attribute') || '';
      const attr = mapAttr(gAttr);
      const funcs = lc ? kids(lc, 'ChannelFunction') : [];
      const coarse = offs[0] - 1;
      if (slots[coarse] == null || slots[coarse] === 'none') { slots[coarse] = attr; labels[coarse] = gAttr; }
      if (offs[1] && FINE_OF[attr]) { slots[offs[1] - 1] = FINE_OF[attr]; labels[offs[1] - 1] = `${gAttr} fijn`; }
      for (let k = 1; k < offs.length; k++) if (slots[offs[k] - 1] == null) { slots[offs[k] - 1] = 'none'; labels[offs[k] - 1] = `${gAttr} (${k + 1})`; }

      const f0 = funcs[0];
      if (attr === 'pan' && f0) panRange = Math.abs(num(f0, 'PhysicalTo', 270) - num(f0, 'PhysicalFrom', -270)) || panRange;
      if (attr === 'tilt' && f0) tiltRange = Math.abs(num(f0, 'PhysicalTo', 135) - num(f0, 'PhysicalFrom', -135)) || tiltRange;
      if ((attr === 'pan' || attr === 'tilt') && f0) { const rf = num(f0, 'RealFade', 0); if (rf > 0.3 && rf < 30) time[attr] = rf; }
      if (attr === 'zoom' && f0) {
        const a = num(f0, 'PhysicalFrom', beamAngle), b = num(f0, 'PhysicalTo', beamAngle);
        zoomMin = Math.min(a, b); zoomMax = Math.max(a, b); zoomInvert = a > b;
      }
      if (attr === 'shutter' && !shutterMap) {
        const items = [];
        for (const f of funcs) {
          const fa = f.getAttribute('Attribute') || '';
          const from = dmx8(f.getAttribute('DMXFrom'));
          const sets = kids(f, 'ChannelSet');
          if (/Strobe|Pulse|Random/i.test(fa) || /Strobe|Pulse|Random/i.test(f.getAttribute('Name') || '')) { items.push({ from, kind: 'strobe' }); continue; }
          if (sets.length) {
            for (const s of sets) {
              const nm = (s.getAttribute('Name') || '').toLowerCase();
              items.push({ from: dmx8(s.getAttribute('DMXFrom')), kind: /clos|dicht|off/.test(nm) ? 'closed' : /strobe|pulse/.test(nm) ? 'strobe' : 'open' });
            }
          } else items.push({ from, kind: 'open' });
        }
        // dubbele startwaarden opruimen
        const uniq = []; items.sort((a, b) => a.from - b.from).forEach((it) => { if (!uniq.length || uniq[uniq.length - 1].from !== it.from) uniq.push(it); else uniq[uniq.length - 1] = it; });
        if (uniq.length) shutterMap = ranges(uniq).map((r) => [r.from, r.to, r.kind]);
      }
      if (attr === 'gobo' && !gobo2) {
        const items = [];
        for (const f of funcs) {
          const wSlots = wheels[f.getAttribute('Wheel')];
          const sets = kids(f, 'ChannelSet');
          for (const s of sets) {
            const idx = parseInt(s.getAttribute('WheelSlotIndex') || '0', 10);
            const slot = wSlots && idx ? wSlots[idx - 1] : null;
            const nm = s.getAttribute('Name') || slot?.name || '';
            if (!slot) { if (/open|empty|no ?gobo/i.test(nm)) items.push({ from: dmx8(s.getAttribute('DMXFrom')), img: null, name: 'Open' }); continue; }
            items.push({ from: dmx8(s.getAttribute('DMXFrom')), img: mediaUrl(slot.media), name: slot.media ? nm : (slot.name || nm) });
          }
          // functie zonder sets, bv. 'Gobo1WheelSpin' of 'NoFeature'
          if (!sets.length) items.push({ from: dmx8(f.getAttribute('DMXFrom')), img: null, name: f.getAttribute('Attribute') === 'NoFeature' ? 'Open' : (f.getAttribute('Name') || 'rotation') });
        }
        if (items.length) {
          const list = ranges(items).map((r) => ({ from: r.from, to: r.to, img: r.img, name: r.name }));
          if (!gobo) gobo = list; else gobo2 = list;
        }
      }
      if (attr === 'colorWheel' && !wheel2) {
        const items = [];
        for (const f of funcs) {
          const wName = f.getAttribute('Wheel');
          const wSlots = wName && wheels[wName];
          const sets = kids(f, 'ChannelSet');
          for (const s of sets) {
            const idx = parseInt(s.getAttribute('WheelSlotIndex') || '0', 10);
            if (!idx || !wSlots || !wSlots[idx - 1]) continue;
            items.push({ from: dmx8(s.getAttribute('DMXFrom')), color: wSlots[idx - 1].color, name: s.getAttribute('Name') || wSlots[idx - 1].name });
          }
          if (!sets.length) items.push({ from: dmx8(f.getAttribute('DMXFrom')), name: f.getAttribute('Name') || 'rotation' });
        }
        if (items.length) {
          const list = ranges(items).map((r) => ({ from: r.from, to: r.to, color: r.color, name: r.name }));
          if (!wheel) wheel = list; else wheel2 = list;
        }
      }
      if (attr === 'prism' && !prismMap) {
        const items = [];
        for (const f of funcs) {
          const fa = f.getAttribute('Attribute') || '';
          const wSlots = wheels[f.getAttribute('Wheel')];
          const sets = kids(f, 'ChannelSet');
          let any = false;
          for (const s of sets) {
            const idx = parseInt(s.getAttribute('WheelSlotIndex') || '0', 10);
            const slot = wSlots && idx ? wSlots[idx - 1] : null;
            const nm = `${s.getAttribute('Name') || ''} ${slot?.name || ''}`;
            const facets = slot ? (slot.facets || (/open/i.test(nm) ? 0 : 3)) : (/open|off|no/i.test(nm) ? 0 : null);
            if (facets == null) continue;
            items.push({ from: dmx8(s.getAttribute('DMXFrom')), facets, linear: /linear|lin\b/i.test(nm) });
            any = true;
          }
          if (!any) {
            const nm = `${f.getAttribute('Name') || ''} ${fa}`;
            items.push({ from: dmx8(f.getAttribute('DMXFrom')), facets: /NoFeature|open|off/i.test(nm) ? 0 : (/linear/i.test(nm) ? 4 : 3), linear: /linear/i.test(nm) });
          }
        }
        if (items.length) {
          const uniq = []; items.sort((a, b) => a.from - b.from).forEach((it) => { if (!uniq.length || uniq[uniq.length - 1].from !== it.from) uniq.push(it); });
          prismMap = ranges(uniq);
        }
      }
    }

    const n = slots.length;
    if (!n) continue;
    const channels = [];
    for (let i = 0; i < n; i++) channels.push({ attr: slots[i] || 'none', label: labels[i] || '' });

    const has = (a) => channels.some((c) => c.attr === a);
    const moving = has('pan') && has('tilt');
    // zonder zoomkanaal: vaste bundel (BeamAngle)
    const bMin = zoomMin ?? beamAngle;
    const bMax = zoomMax ?? beamAngle;
    let kind;
    if (moving) kind = bMax <= 6 ? 'moving-beam' : (has('gobo') || has('colorWheel') || has('cyan')) && beamType !== 'Wash' ? 'moving-spot' : 'moving-wash';
    else if (rectRatio > 3 || /bar|batten|strip|cyc/i.test(name)) kind = 'led-bar';
    else if (/blinder|molefay/i.test(name)) kind = 'blinder';
    else if (/strobe/i.test(name) || (has('shutter') && !has('red') && !has('intensity'))) kind = 'strobe';
    else if (has('red') || has('cyan')) kind = 'led-par';
    else if (beamType === 'Spot') kind = 'profile';
    else if (beamType === 'Fresnel' || beamType === 'PC') kind = 'fresnel';
    else kind = 'par';

    types.push({
      id: `gdtf-${ftId}-${modeName}`.replace(/[^\w-]+/g, '_'),
      name: `${shortName} · ${modeName}`,
      manufacturer,
      kind,
      beam: { min: +bMin.toFixed(1), max: +bMax.toFixed(1) },
      lumens: Math.round(lumens),
      cct: Math.round(cct),
      pan: Math.round(panRange),
      tilt: Math.round(tiltRange),
      panTime: time.pan,
      tiltTime: time.tilt,
      zoomInvert,
      edge: beamType === 'Spot' ? 0.08 : beamType === 'Beam' ? 0.03 : 0.6,
      shutterMap: shutterMap || undefined,
      wheel: wheel || undefined,
      wheel2: wheel2 || undefined,
      gobo: gobo || undefined,
      gobo2: gobo2 || undefined,
      prismMap: prismMap || undefined,
      physical,
      gdtfTree: hasModelFiles ? gdtfTree : undefined,
      channels,
      source: 'gdtf',
      gdtf: { file: fileName, fixtureTypeId: ftId, mode: modeName, longName: name },
      thumb,
    });
  }
  if (!types.length) throw new Error('geen bruikbare DMX-modes gevonden');
  // modelbestanden niet in het type zelf opslaan (te groot); de importer bewaart ze apart
  Object.defineProperty(types, 'modelFiles', { value: modelFiles, enumerable: false });
  // Alle wielen van de fabrikant (in de volgorde waarin de gobo-/kleurkanalen ze gebruiken), zonder 'Open'.
  // Hiermee krijgen handgemaakte profielen (exacte DMX-bereiken) toch de echte gobo-afbeeldingen.
  const order = { gobo: [], color: [] };
  for (const ch of xml.querySelectorAll('DMXModes > DMXMode DMXChannel')) {
    const a = mapAttr(ch.querySelector('LogicalChannel')?.getAttribute('Attribute') || '');
    const kind = a === 'gobo' ? 'gobo' : a === 'colorWheel' ? 'color' : null;
    if (!kind) continue;
    for (const f of ch.querySelectorAll('ChannelFunction')) { const w = f.getAttribute('Wheel'); if (w && wheels[w] && !order[kind].includes(w)) order[kind].push(w); }
  }
  const real = (list) => list.filter((sl, i) => !(/^(open|empty|no ?gobo|white)$/i.test(sl.name.trim()) || (i === 0 && !sl.media && /open/i.test(sl.name))));
  const wheelSlots = {
    gobo: order.gobo.map((w) => real(wheels[w]).map((sl) => ({ name: sl.name, img: mediaUrl(sl.media) }))),
    color: order.color.map((w) => real(wheels[w]).map((sl) => ({ name: sl.name, color: sl.color }))),
  };
  Object.defineProperty(types, 'wheelSlots', { value: wheelSlots, enumerable: false });
  return types;
}
