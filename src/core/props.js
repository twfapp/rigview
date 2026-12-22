// RigView – Instrumenten en podiumspullen (objecttype 'prop', soort in `style`).
// Maten in meters op ware grootte: w = breedte (x), d = diepte (z), h = hoogte. Voorkant wijst naar +z (de zaal).
// Hier alleen de gegevens; de 3D-modellen staan in three/props.js, de plattegrondtekens in io/propPlan.js.
export const PROPS = {
  grand: { name: 'Vleugel (klep open)', group: 'inst', w: 2.10, d: 1.50, h: 1.00, top: 1.75, color: '#0c0c0e', power: false },
  upright: { name: 'Piano (staand)', group: 'inst', w: 1.50, d: 0.62, h: 1.20, color: '#1a1210' },
  keys: { name: 'Keyboard op standaard', group: 'inst', w: 1.35, d: 0.35, h: 0.90, color: '#17181b' },
  bench: { name: 'Pianokruk', group: 'inst', w: 0.60, d: 0.36, h: 0.50, color: '#111113' },
  'guitar-ac': { name: 'Akoestische gitaar op standaard', group: 'inst', w: 0.42, d: 0.40, h: 1.10, color: '#c98a45' },
  'guitar-el': { name: 'Elektrische gitaar op standaard', group: 'inst', w: 0.36, d: 0.40, h: 1.06, color: '#a3201c' },
  'guitar-bass': { name: 'Basgitaar op standaard', group: 'inst', w: 0.36, d: 0.40, h: 1.22, color: '#23406e' },
  drums: { name: 'Drumstel', group: 'inst', w: 1.90, d: 1.60, h: 1.25, color: '#7a1c24' },
  mic: { name: 'Zangmicrofoon op statief', group: 'sound', w: 0.50, d: 0.50, h: 1.60, color: '#1b1c20' },
  boom: { name: 'Microfoon op hengelstatief', group: 'sound', w: 0.60, d: 0.90, h: 1.30, color: '#1b1c20' },
  wedge: { name: 'Monitor (wedge)', group: 'sound', w: 0.56, d: 0.42, h: 0.34, color: '#17181b' },
  amp: { name: 'Gitaarversterker', group: 'sound', w: 0.62, d: 0.27, h: 0.52, color: '#1c1a19' },
  di: { name: 'DI-box', group: 'sound', w: 0.12, d: 0.14, h: 0.06, color: '#2f5fa8' },
  power: { name: '230V-aansluiting', group: 'stage', w: 0.24, d: 0.10, h: 0.06, color: '#e0a100' },
  music: { name: 'Lessenaar', group: 'stage', w: 0.50, d: 0.40, h: 1.20, color: '#1b1c20' },
  console: { name: 'Lichttafel op tafel', group: 'stage', w: 1.40, d: 0.75, h: 0.75, color: '#22242a' },
};

export const PROP_GROUPS = { inst: 'Instrumenten', sound: 'Geluid', stage: 'Podiumspullen' };
export const propDef = (o) => PROPS[o?.style] || PROPS.wedge;

// Voor de bibliotheek, het rechtsklikmenu en het zoekvenster
export const PROP_CATALOG = Object.entries(PROPS).map(([style, p]) => ({
  type: 'prop', name: p.name, icon: style.startsWith('guitar') ? 'guitar' : ['grand', 'upright', 'keys'].includes(style) ? 'piano' : ['mic', 'boom'].includes(style) ? 'mic' : p.group === 'sound' ? 'speaker' : 'box',
  group: PROP_GROUPS[p.group], size: [p.w, p.d], defaults: { style, color: p.color },
}));
