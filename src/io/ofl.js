import { rotMapFromCaps, prismFromCaps } from '../core/capParse.js';
// RigView – Open Fixture Library (open-fixture-library.org) omzetten naar RigView-fixturetypes.
// Elke mode wordt een eigen type, net als bij GDTF.

const COLOR_ATTR = {
  red: 'red', green: 'green', blue: 'blue', white: 'white', 'warm white': 'white', 'cold white': 'white',
  amber: 'amber', lime: 'lime', uv: 'uv', cyan: 'cyan', magenta: 'magenta', yellow: 'yellow',
};

const deg = (s) => { const m = /(-?[\d.]+)\s*deg/.exec(String(s || '')); return m ? parseFloat(m[1]) : null; };

// bepaal de hoofdfunctie van een kanaal
function channelAttr(name, ch, wheels) {
  const caps = ch.capability ? [ch.capability] : (ch.capabilities || []);
  // weeg op DMX-bereik: het type dat het grootste deel beslaat
  const weight = {};
  for (const c of caps) {
    const span = c.dmxRange ? c.dmxRange[1] - c.dmxRange[0] + 1 : 256;
    weight[c.type] = (weight[c.type] || 0) + span;
  }
  const main = Object.entries(weight).sort((a, b) => b[1] - a[1])[0]?.[0];
  const c0 = caps.find((c) => c.type === main) || caps[0] || {};
  switch (main) {
    case 'Intensity': return 'intensity';
    case 'Pan': return 'pan';
    case 'Tilt': return 'tilt';
    case 'ColorIntensity': return COLOR_ATTR[String(c0.color || '').toLowerCase()] || 'none';
    case 'ShutterStrobe': return 'shutter';
    case 'StrobeSpeed': case 'StrobeDuration': return 'shutter';
    case 'ColorPreset': return 'colorWheel';
    case 'ColorTemperature': return 'ctc';
    case 'Zoom': return 'zoom';
    case 'Focus': return 'focus';
    case 'Iris': case 'IrisEffect': return 'iris';
    case 'Prism': case 'PrismRotation': return 'prism';
    case 'Frost': case 'FrostEffect': return 'frost';
    case 'PanTiltSpeed': case 'Speed': return 'speed';
    case 'Maintenance': return 'control';
    case 'WheelSlot': case 'WheelShake': case 'WheelRotation': case 'WheelSlotRotation': {
      const wn = c0.wheel || name;
      if (/colou?r/i.test(wn)) return 'colorWheel';
      if (/gobo/i.test(wn)) return /rot/i.test(name) || main !== 'WheelSlot' ? 'goboRot' : 'gobo';
      const w = wheels?.[wn];
      if (w && w.slots?.some((s) => s.type === 'Color')) return 'colorWheel';
      return 'gobo';
    }
    default: return 'none';
  }
}

function shutterMapOf(ch) {
  const caps = ch.capabilities || (ch.capability ? [{ ...ch.capability, dmxRange: [0, 255] }] : []);
  const out = [];
  for (const c of caps) {
    if (!c.dmxRange) continue;
    let kind = 'open';
    if (c.type === 'ShutterStrobe') kind = c.shutterEffect === 'Closed' ? 'closed' : c.shutterEffect === 'Open' ? 'open' : 'strobe';
    else if (c.type === 'StrobeSpeed') kind = 'strobe';
    else if (c.type === 'NoFunction') kind = 'open';
    out.push([c.dmxRange[0], c.dmxRange[1], kind]);
  }
  if (!out.length) return null;
  // Eén strobebereik over alles (vaak bij goedkope fixtures): 0–9 = gewoon aan
  if (out[0][0] === 0 && out[0][2] === 'strobe' && out[0][1] - out[0][0] > 200) { out[0][0] = 10; out.unshift([0, 9, 'open']); }
  return out;
}

// OFL-capabilities als tekst, zodat capParse ze kan lezen
function capsText(ch) {
  const caps = ch.capabilities || (ch.capability ? [{ ...ch.capability, dmxRange: [0, 255] }] : []);
  return caps.filter((c) => c.dmxRange).map((c) => ({ min: c.dmxRange[0], max: c.dmxRange[1], preset: c.type,
    text: [c.comment, c.speedStart && `${c.speedStart} to ${c.speedEnd || c.speedStart}`, c.speed, c.angleStart != null || c.angle != null ? 'index angle' : '', c.type === 'NoFunction' ? 'no function' : '', c.type === 'Prism' && !c.comment ? 'prism' : ''].filter(Boolean).join(' ') }));
}

function wheelOf(ch, wheels, name) {
  const caps = ch.capabilities || [];
  const out = [];
  for (const c of caps) {
    if (!c.dmxRange) continue;
    if (c.type === 'ColorPreset' && c.colors?.length) { out.push({ from: c.dmxRange[0], to: c.dmxRange[1], color: c.colors[0], name: c.comment || '' }); continue; }
    if (c.type !== 'WheelSlot' || c.slotNumber == null) continue;
    const w = wheels?.[c.wheel || name];
    const slot = w?.slots?.[Math.round(c.slotNumber) - 1];
    if (!slot) continue;
    const color = slot.type === 'Open' ? '#ffffff' : slot.colors?.[0];
    if (!color) continue;
    out.push({ from: c.dmxRange[0], to: c.dmxRange[1], color, name: slot.name || '' });
  }
  return out.length ? out : null;
}

export function convertOfl(fx, manufacturer, key) {
  if (fx.redirectTo) throw new Error(`zie ${fx.redirectTo}`);
  const phys = fx.physical || {};
  const lens = phys.lens?.degreesMinMax;
  const lumens = phys.bulb?.lumens || (phys.power ? phys.power * 30 : 5000);
  const cct = phys.bulb?.colorTemperature || 6500;
  const wheels = fx.wheels || {};
  const chans = fx.availableChannels || {};

  // fijn-kanalen: alias → hoofdkanaal
  const fineOf = {};
  for (const [n, ch] of Object.entries(chans)) (ch.fineChannelAliases || []).forEach((a) => (fineOf[a] = n));

  const attrOf = {};
  for (const [n, ch] of Object.entries(chans)) attrOf[n] = channelAttr(n, ch, wheels);

  const types = [];
  for (const mode of fx.modes || []) {
    let panRange = 540, tiltRange = 270, zoom = null, shutterMap = null, wheel = null, goboRotMap = null, prismMap = null, prismSpin = null, prismRotMap = null;
    const channels = (mode.channels || []).map((n) => {
      if (n == null || typeof n !== 'string') return { attr: 'none', label: '' };
      if (fineOf[n]) {
        const a = attrOf[fineOf[n]];
        return { attr: { pan: 'panFine', tilt: 'tiltFine', intensity: 'intensityFine' }[a] || 'none', label: n };
      }
      const ch = chans[n];
      if (!ch) return { attr: 'none', label: n };
      const a = attrOf[n];
      const cap = ch.capability || ch.capabilities?.find((c) => c.type === (a === 'pan' ? 'Pan' : a === 'tilt' ? 'Tilt' : a === 'zoom' ? 'Zoom' : '_'));
      if (a === 'pan' && cap) panRange = (deg(cap.angleEnd) ?? 540) - (deg(cap.angleStart) ?? 0) || panRange;
      if (a === 'tilt' && cap) tiltRange = (deg(cap.angleEnd) ?? 270) - (deg(cap.angleStart) ?? 0) || tiltRange;
      if (a === 'zoom' && cap) { const s = deg(cap.angleStart), e = deg(cap.angleEnd); if (s != null && e != null) zoom = { min: Math.min(s, e), max: Math.max(s, e), invert: s > e }; }
      if (a === 'shutter' && !shutterMap) shutterMap = shutterMapOf(ch);
      if (a === 'colorWheel' && !wheel) wheel = wheelOf(ch, wheels, n);
      if (a === 'goboRot' && !goboRotMap) goboRotMap = rotMapFromCaps(capsText(ch));
      if (a === 'prism') {
        const caps = ch.capabilities || [ch.capability || {}];
        const isRot = caps.every((c) => c.type !== 'Prism') || /rot|spin|index/i.test(n);
        if (isRot && !prismRotMap) prismRotMap = rotMapFromCaps(capsText(ch));
        else if (!isRot && !prismMap) { const pr = prismFromCaps(capsText(ch)); if (pr) { prismMap = pr.map; prismSpin = pr.spin; } }
      }
      return { attr: a, label: n };
    });
    if (!channels.length) continue;
    const has = (x) => channels.some((c) => c.attr === x);
    const cats = (fx.categories || []).join(' ');
    const bMin = zoom?.min ?? lens?.[0] ?? 25;
    const bMax = zoom?.max ?? lens?.[1] ?? bMin;
    let kind;
    if (has('pan') && has('tilt')) kind = bMax <= 6 ? 'moving-beam' : (has('gobo') || has('colorWheel') || has('cyan')) ? 'moving-spot' : 'moving-wash';
    else if (/Pixel Bar|Linear|Matrix/.test(cats)) kind = 'led-bar';
    else if (/Blinder/.test(cats)) kind = 'blinder';
    else if (/Strobe/.test(cats) && !has('red')) kind = 'strobe';
    else if (has('red') || has('cyan')) kind = 'led-par';
    else kind = 'par';

    types.push({
      id: `ofl-${key}-${mode.shortName || mode.name}`.replace(/[^\w-]+/g, '_'),
      name: `${fx.name} · ${mode.shortName || mode.name}`,
      manufacturer,
      kind,
      beam: { min: +(+bMin).toFixed(1), max: +(+bMax).toFixed(1) },
      lumens: Math.round(lumens),
      cct: Math.round(cct),
      pan: Math.round(Math.abs(panRange)),
      tilt: Math.round(Math.abs(tiltRange)),
      zoomInvert: !!zoom?.invert,
      edge: kind === 'moving-spot' || kind === 'profile' ? 0.08 : kind === 'moving-beam' ? 0.03 : 0.55,
      shutterMap: shutterMap || undefined,
      wheel: wheel || undefined,
      goboRotMap: goboRotMap || undefined,
      prismMap: prismMap || undefined,
      prismSpin: prismSpin || undefined,
      prismRotMap: prismRotMap || undefined,
      channels,
      source: 'ofl',
      ofl: { key, mode: mode.name },
    });
  }
  if (!types.length) throw new Error('geen bruikbare modes');
  return types;
}
