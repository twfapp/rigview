import GOBO_WORDS from '../data/goboWords.json' with { type: 'json' };
// RigView – Kleur- en gobowielen uitlezen uit een DMX-waarde.
// Veel bibliotheken (QLC+, OFL, GDTF) beschrijven wielen onvolledig: één exacte waarde per kleur/gobo
// met 'tussenstanden', slots zonder kleurcode of afbeelding, of helemaal geen wieldata. Lichttafels
// sturen vaak net een andere waarde dan de bibliotheek. Daarom zoeken we hier ruim:
//   1. het slot waar de waarde in valt, als dat een kleur/afbeelding (of 'open') heeft;
//   2. anders de kleur uit de naam van het slot ("Deep Red", "CTO", "Rood", "Gobo 3" …);
//   3. anders het dichtstbijzijnde bruikbare slot;
//   4. geen wieldata: een standaardwiel (8 kleuren / 8 gobo's) verdeeld over de waarden.

const NAMED = [
  [/\b(uv|black ?light|blacklight)\b/, '#7a2cff'],
  [/\b(deep|dark|congo)\s*blue|\bcongo\b|\bdonkerblauw/, '#1b1bd0'],
  [/\b(light|lt|pale|ice|sky)\s*blue|\blichtblauw|\bcyan\b|\bturquoise|\bturkoois|\bteal/, '#36c8ff'],
  [/\bctb\b|\bcolor ?temp.*blue|\b(5600|6000|6500|7000|8000)\s?k\b|\bdaylight/, '#d6e6ff'],
  [/\bcto\b|\bwarm\b|\b(2700|3000|3200)\s?k\b|\btungsten/, '#ffc27a'],
  [/\bblue|\bblauw/, '#1f4bff'],
  [/\b(deep|dark)\s*red|\bdonkerrood/, '#b3000a'],
  [/\bred|\brood|\brouge/, '#ff1a1a'],
  [/\bamber|\bbarnsteen/, '#ffb000'],
  [/\borange|\boranje/, '#ff7a00'],
  [/\b(lime|mint|light green|lichtgroen)/, '#9cff3a'],
  [/\bgreen|\bgroen|\bvert/, '#14d832'],
  [/\byellow|\bgeel|\bjaune/, '#ffe600'],
  [/\bmagenta/, '#ff1aa8'],
  [/\b(pink|roze|rose)\b/, '#ff6ad5'],
  [/\b(lavender|lavendel|lilac)/, '#c39bff'],
  [/\b(purple|violet|paars)/, '#8a2bff'],
  [/\b(white|wit|open|clear|no colou?r|neutral)\b/, '#ffffff'],
];

export function nameToColor(name) {
  const n = String(name || '').toLowerCase();
  if (!n) return null;
  // bij een tussenstand "Rood/Blauw" de eerste kleur nemen
  const first = n.split(/\s*[\/>→–&-]\s*/)[0];
  for (const [re, c] of NAMED) if (re.test(first)) return c;
  for (const [re, c] of NAMED) if (re.test(n)) return c;
  return null;
}

const gap = (s, v) => (v < s.from ? s.from - v : v > s.to ? v - s.to : 0);

// ---------- kleuren ----------
const STD_COLORS = ['#ffffff', '#ff1a1a', '#ff7a00', '#ffe600', '#14d832', '#36c8ff', '#1f4bff', '#8a2bff', '#ff1aa8'];

// kleurtemperatuur → benadering in sRGB (Tanner Helland)
function kelvinHex(K) {
  const t = Math.max(1000, Math.min(40000, K)) / 100;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return '#' + [r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
}

function slotColor(s) {
  if (s.color && /^#[0-9a-f]{6}$/i.test(s.color)) return s.color;
  const k = /(\d{4,5})\s?k\b/i.exec(String(s.name || ''));
  if (k && !/->|→|\//.test(s.name)) return kelvinHex(+k[1]);
  const named = nameToColor(s.name);
  if (named) return named;
  // "Colour 3" / "Kleur 3" zonder kleurcode → standaardkleur nummer 3 (niet bij tussenstanden)
  const m = /(?:colou?r|kleur|col\.?|position|pos\.?|filter|slot)\s*#?\s*(\d+)/i.exec(String(s.name || ''));
  if (m && !/[&\/]/.test(s.name)) return STD_COLORS[1 + ((+m[1] - 1) % (STD_COLORS.length - 1))];
  return null;
}

// Geeft '#rrggbb' of null (= geen kleurfilter). mix = lamp mengt zelf (RGB/CMY): dan alleen een
// kleur als de waarde precies in een kleurslot valt (macro-kanalen mogen RGB niet verkleuren).
const NOFUNC_RE = /no function|not used|no macro|^\s*off\s*$|blackout|manual|^\s*$|reserved|unused/i;
export function wheelColor(type, v, list = type.wheel, mix = null) {
  const ch = type.channels || [];
  if (mix == null) mix = ch.some((c) => ['red', 'green', 'blue', 'cyan', 'magenta', 'yellow'].includes(c.attr));
  if (list && list.length) {
    const exact = list.find((s) => v >= s.from && v <= s.to);
    if (exact) {
      const c = slotColor(exact);
      if (c) return c;
      if (mix || NOFUNC_RE.test(String(exact.name || ''))) return null;
      // scrol/rotatie-bereik: geen vaste kleur → dichtstbijzijnde kleur
    } else if (mix) return null;
    let best = null, bd = Infinity;
    for (const s of list) {
      const c = slotColor(s);
      if (!c) continue;
      const d = gap(s, v);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  // geen wieldata: alleen bij lampen die écht een kleurwiel hebben (geen RGB/CMY-menging)
  if (mix || list !== type.wheel) return null;
  if (v < 8) return null;
  const idx = Math.min(STD_COLORS.length - 1, 1 + Math.floor(((v - 8) % 128) / (120 / 8)));
  return STD_COLORS[idx];
}

// ---------- gobo's ----------
const STD_GOBOS = ['Others/gobo00005.svg', 'Others/gobo00006.svg', 'Others/gobo00011.svg', 'Others/gobo00014.svg', 'Others/gobo00020.svg', 'Others/gobo00026.svg', 'Others/gobo00001.svg', 'Others/gobo00013.svg', 'Others/gobo00016.svg', 'Others/gobo00017.svg', 'Others/gobo00018.svg', 'Others/gobo00023.svg'];
const stdGobo = (n) => STD_GOBOS[(Math.max(1, n) - 1) % STD_GOBOS.length];
// "Gobo 3", "Static 3", "Position 3", "Image 3", "Index-Position 3", "3", "Gobo3 shake"
const goboNum = (name) => {
  const s = String(name || '');
  const m = /(?:gobo|static|glass|position|pos\.?|image|img|slot|metal|index[- ]position|rotating|rot\.?)\s*#?\s*(\d+)/i.exec(s) || /^\s*(\d+)\s*(?:shake.*)?$/i.exec(s);
  return m ? +m[1] : null;
};
const OPEN_RE = /^\s*(open|white|wit|blanc|blank|clear|hole|empty|leeg|no gobo|without gobo)\b|\(open\)|\[open\]|^\s*open\/hole/i;
const FUNC_RE = /rotat|scroll|rainbow|speed|\bstop\b|no function|not used|cycle|music|sound|see manual|channel level|macro|reserved|default|indexing|\bccw\b|\bcw\b|\bfast\b|\bslow\b|random|blackout|^closed?$|effect|\bhome\b|capability|wheel/i;
const shakeBase = (n) => String(n || '').replace(/\s*[-–(]?\s*(shake|shaking|wobble|vibrat).*$/i, '').trim();
const wordGobo = (name) => {
  const n = String(name || '').toLowerCase();
  for (const k of Object.keys(GOBO_WORDS)) if (new RegExp(`\\b${k}\\b`).test(n)) return GOBO_WORDS[k];
  return null;
};

// Per wiel één keer uitrekenen: per slot een afbeelding, 'open' of null (onbekend/functie)
const resolved = new WeakMap();
function resolveList(list) {
  if (resolved.has(list)) return resolved.get(list);
  const res = new Array(list.length).fill(null);
  const byName = new Map();
  let seq = 0;
  list.forEach((s, i) => {
    const name = String(s.name || '');
    if (s.img) { res[i] = s.img; byName.set(shakeBase(name).toLowerCase(), s.img); return; }
    if (OPEN_RE.test(name) || (!name && i === 0)) { res[i] = 'open'; return; }
    if (/\S\s*(\/|->|→|>)\s*\S/.test(name) && !/open\/hole/i.test(name)) return; // tussenstand
    const base = shakeBase(name).toLowerCase();
    if (byName.has(base)) { res[i] = byName.get(base); return; }
    const n = goboNum(name);
    if (n != null) { res[i] = stdGobo(n); byName.set(base, res[i]); return; }
    if (FUNC_RE.test(name) || !name.trim()) return;
    // beschrijvende naam ("Stars", "Spiral", "Fibroid texture glass") → passende of volgende standaardgobo
    seq++;
    res[i] = wordGobo(name) || stdGobo(seq);
    byName.set(base, res[i]);
  });
  // tweede ronde: shake-slots met een naam die pas later voorkomt
  list.forEach((s, i) => { if (res[i] == null) { const b = byName.get(shakeBase(s.name).toLowerCase()); if (b) res[i] = b; } });
  resolved.set(list, res);
  return res;
}

// Geeft een gobo-afbeelding (pad onder /gobos of data-URL) of null (open)
export function wheelGobo(type, v, list = type.gobo) {
  if (list && list.length) {
    const res = resolveList(list);
    const exact = list.findIndex((s) => v >= s.from && v <= s.to);
    if (exact >= 0 && res[exact]) return res[exact] === 'open' ? null : res[exact];
    let best = null, bd = Infinity;
    list.forEach((s, i) => {
      if (!res[i]) return;
      const d = gap(s, v);
      if (d < bd) { bd = d; best = res[i]; }
    });
    return best === 'open' ? null : best;
  }
  // geen wieldata: standaardwiel – 0–7 open, daarna 8 gobo's, boven 128 (scroll/shake) zelfde volgorde
  if (list !== type.gobo) return null;
  if (v < 8) return null;
  return stdGobo(1 + Math.floor(((v - 8) % 128) / (120 / 8)));
}

// Gobo shake: staat de waarde in een shake-stand ('Gobo 3 shake', 'Open shake', 'Gobo 1-7 shake')?
// Geeft 0 (geen shake) of een snelheid 0,15–1 (binnen het bereik van langzaam naar snel).
const SHAKE_RE = /shak|wobbl|vibrat/i;
export function goboShake(type, v, list = type.gobo) {
  if (!list || !list.length || v == null) return 0;
  const s = list.find((x) => v >= x.from && v <= x.to);
  if (!s || !SHAKE_RE.test(String(s.name || ''))) return 0;
  const span = Math.max(1, s.to - s.from);
  return 0.15 + 0.85 * ((v - s.from) / span);
}

// Kiesbare gobo's voor de Programmer (unieke afbeeldingen; anders het standaardwiel)
export function goboChoices(type) {
  const out = [];
  for (const l of [type.gobo, type.gobo2]) if (l && l.length) resolveList(l).forEach((g) => { if (g && g !== 'open' && !out.includes(g)) out.push(g); });
  if (!out.length && (type.channels || []).some((c) => c.attr === 'gobo')) return STD_GOBOS.slice(0, 8);
  return out;
}

// Prisma: aantal facetten (0 = uit) en lineair of rond, uit de prismakaart van het type
export function prismState(type, v) {
  const map = type.prismMap;
  if (map && map.length) {
    const s = map.find((x) => v >= x.from && v <= x.to) || null;
    return s ? { facets: s.facets || 0, linear: !!s.linear } : { facets: 0, linear: false };
  }
  return { facets: v > 20 ? 3 : 0, linear: false };
}
