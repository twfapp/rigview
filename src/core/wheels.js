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

const isOpenName = (n) => /^\s*(open|white|wit|no gobo|hole|clear|empty|leeg)\b/i.test(String(n || '')) && !/gobo\s*#?\d|colou?r\s*#?\d/i.test(String(n || ''));
const gap = (s, v) => (v < s.from ? s.from - v : v > s.to ? v - s.to : 0);

// ---------- kleuren ----------
const STD_COLORS = ['#ffffff', '#ff1a1a', '#ff7a00', '#ffe600', '#14d832', '#36c8ff', '#1f4bff', '#8a2bff', '#ff1aa8'];

function slotColor(s) {
  if (s.color && /^#[0-9a-f]{6}$/i.test(s.color)) return s.color;
  const named = nameToColor(s.name);
  if (named) return named;
  // "Colour 3" / "Kleur 3" zonder kleurcode → standaardkleur nummer 3 (niet bij tussenstanden)
  const m = /(?:colou?r|kleur|col\.?)\s*#?\s*(\d+)/i.exec(String(s.name || ''));
  if (m && !/[&\/]/.test(s.name)) return STD_COLORS[1 + ((+m[1] - 1) % (STD_COLORS.length - 1))];
  return null;
}

// Geeft '#rrggbb' of null (= geen kleurfilter)
export function wheelColor(type, v) {
  const list = type.wheel;
  if (list && list.length) {
    const exact = list.find((s) => v >= s.from && v <= s.to);
    if (exact) {
      const c = slotColor(exact);
      if (c) return c;
      // scrol/rotatie-bereik: geen vaste kleur → dichtstbijzijnde kleur
    }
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
  const ch = type.channels || [];
  if (ch.some((c) => ['red', 'green', 'blue', 'cyan', 'magenta', 'yellow'].includes(c.attr))) return null;
  if (v < 8) return null;
  const idx = Math.min(STD_COLORS.length - 1, 1 + Math.floor(((v - 8) % 128) / (120 / 8)));
  return STD_COLORS[idx];
}

// ---------- gobo's ----------
const STD_GOBOS = ['Others/gobo00005.svg', 'Others/gobo00006.svg', 'Others/gobo00011.svg', 'Others/gobo00014.svg', 'Others/gobo00020.svg', 'Others/gobo00026.svg', 'Others/gobo00001.svg', 'Others/gobo00013.svg', 'Others/gobo00016.svg', 'Others/gobo00017.svg', 'Others/gobo00018.svg', 'Others/gobo00023.svg'];
const goboNum = (name) => { const m = /gobo\s*#?\s*(\d+)/i.exec(String(name || '')); return m ? +m[1] : null; };
const stdGobo = (n) => STD_GOBOS[(Math.max(1, n) - 1) % STD_GOBOS.length];

// 'open' = expliciet geen gobo; img = afbeelding; null = onbekend
function slotGobo(s, i) {
  if (s.img) return s.img;
  if (isOpenName(s.name) || (s.name == null && i === 0)) return 'open';
  if (/\//.test(String(s.name || ''))) return null; // tussenstand
  const n = goboNum(s.name);
  if (n != null) return stdGobo(n);
  return null;
}

// Geeft een gobo-afbeelding (pad onder /gobos) of null (open)
export function wheelGobo(type, v, list = type.gobo) {
  if (list && list.length) {
    const exact = list.findIndex((s) => v >= s.from && v <= s.to);
    if (exact >= 0) {
      const g = slotGobo(list[exact], exact);
      if (g === 'open') return null;
      if (g) return g;
    }
    let best = null, bd = Infinity;
    list.forEach((s, i) => {
      const g = slotGobo(s, i);
      if (!g) return;
      const d = gap(s, v);
      if (d < bd) { bd = d; best = g; }
    });
    return best === 'open' ? null : best;
  }
  // geen wieldata: standaardwiel – 0–7 open, daarna 8 gobo's, boven 128 (scroll/shake) zelfde volgorde
  if (list !== type.gobo) return null;
  if (v < 8) return null;
  return stdGobo(1 + Math.floor(((v - 8) % 128) / (120 / 8)));
}

// Kiesbare gobo's voor de Programmer (unieke afbeeldingen; anders het standaardwiel)
export function goboChoices(type) {
  const list = type.gobo;
  const out = [];
  for (const l of [list, type.gobo2]) if (l && l.length) l.forEach((s, i) => { const g = slotGobo(s, i); if (g && g !== 'open' && !out.includes(g)) out.push(g); });
  if (!out.length && (type.channels || []).some((c) => c.attr === 'gobo')) return STD_GOBOS.slice(0, 8);
  return out;
}
