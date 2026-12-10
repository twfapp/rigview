// RigView – kanaalbereiken (capabilities) uit QLC+/OFL/GDTF-tekst omzetten naar wat de weergave
// nodig heeft: rotatiekanalen (index / draaien links-rechts / stop, snel↔langzaam) en prisma's
// (aantal facetten, lineair, ingebouwde rotatie). Gebruikt door de catalogus-bouwer en de DMX-motor.

// caps: [{ min, max, text, preset }]
export function rotMapFromCaps(caps) {
  const out = [];
  for (const c of caps) {
    const t = `${c.preset || ''} ${c.text || ''}`.toLowerCase();
    let kind = null;
    if (/stop|no rot|no function|nofunction|^\s*off\s*$/.test(t)) kind = 'stop';
    else if (/index|position|angle|indexed|fixed rot|static/.test(t) && !/spin|continuous|rotation (cw|ccw)/.test(t)) kind = 'index';
    else if (/counter|ccw|anti|reverse|backward|left|countercloc/.test(t)) kind = 'ccw';
    else if (/cw|clock|forward|right|rotat|spin|rotation/.test(t)) kind = 'cw';
    if (!kind) continue;
    const fs = /fast\s*(->|→|to|-)?\s*slow|fasttoslow/.test(t.replace(/\s+/g, ' ')) ? 1 : 0;
    out.push([c.min, c.max, kind, fs]);
  }
  // alleen zinnig als er echt draai-informatie in staat
  return out.some((r) => r[2] === 'cw' || r[2] === 'ccw' || r[2] === 'index') ? out : null;
}

export function prismFromCaps(caps) {
  const map = [];
  const spin = [];
  let last = 3;
  let any = false;
  for (const c of caps) {
    const t = `${c.preset || ''} ${c.text || ''}`.toLowerCase();
    const f = /(\d+)\s*-?\s*(facet|fold|face|beam|x prism|prism)/.exec(t) || /prism\s*(\d+)\b/.exec(t);
    const linear = /linear|lin\b|line/.test(t);
    const open = /^\s*(open|no prism|off|out|no function|none|without)|prism out|prism off|no effect/.test(t.trim());
    if (open && !/rot|spin/.test(t)) { map.push({ from: c.min, to: c.max, facets: 0 }); continue; }
    let facets = f ? Math.max(2, Math.min(8, +f[1])) : (/prism|facet/.test(t) ? last : null);
    if (facets == null && /rot|spin|index/.test(t)) facets = last;
    if (facets == null) continue;
    last = facets; any = true;
    map.push({ from: c.min, to: c.max, facets, linear });
    // rotatie in hetzelfde kanaal (prisma in + draaien)
    if (/rot|spin|cw|ccw|clock/.test(t)) {
      const dir = /counter|ccw|anti|reverse|backward|left/.test(t) ? -1 : 1;
      const fs = /fast\s*(->|→|to|-)?\s*slow/.test(t) ? 1 : 0;
      if (/index|position|angle/.test(t)) spin.push([c.min, c.max, 0, 0, 'index']);
      else spin.push([c.min, c.max, dir, fs]);
    } else if (/stop/.test(t)) spin.push([c.min, c.max, 0, 0]);
  }
  return any ? { map, spin: spin.length ? spin : null } : null;
}

// Uit een rotatiekaart: { spin (rad/s), index (rad | null) }
export function rotFromMap(map, v, MAX = 7) {
  const r = map.find((x) => v >= x[0] && v <= x[1]);
  if (!r) return null;
  const p = r[1] > r[0] ? (v - r[0]) / (r[1] - r[0]) : 0;
  if (r[2] === 'index') return { spin: 0, index: p * Math.PI * 2 };
  if (r[2] === 'stop') return { spin: 0, index: null };
  const sp = MAX * (0.08 + 0.92 * (r[3] ? 1 - p : p));
  return { spin: r[2] === 'ccw' ? -sp : sp, index: null };
}
