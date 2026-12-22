// RigView – Instrumenten en podiumspullen in bovenaanzicht (plattegrondtekens voor de PDF).
// Lokale coördinaten: x naar rechts, z naar de zaal (= omlaag op papier), k = mm papier per meter.
const n = (v) => Math.round(v * 100) / 100;

export function propSymbol(style, p, k) {
  const R = (x, z, w, d, cls = 'ps') => `<rect x="${n(x * k)}" y="${n(z * k)}" width="${n(w * k)}" height="${n(d * k)}" class="${cls}"/>`;
  const C = (x, z, r, cls = 'ps') => `<circle cx="${n(x * k)}" cy="${n(z * k)}" r="${n(r * k)}" class="${cls}"/>`;
  const P = (d, cls = 'ps') => `<path d="${d.replace(/-?\d+(\.\d+)?/g, (v) => n(+v * k))}" class="${cls}"/>`;
  const { w, d } = p;
  switch (style) {
    case 'grand': return P('M-1.05 -0.75 L0.8 -0.75 C1.07 -0.75 1.07 -0.13 0.77 -0.09 C0.3 -0.03 0.33 0.75 -0.2 0.75 L-1.05 0.75 Z') + R(-1.3, -0.75, 0.25, 1.5) + R(-1.28, -0.615, 0.15, 1.23, 'psf');
    case 'upright': return R(-w / 2, -0.31, w, 0.34) + R(-w / 2, 0.03, w, 0.28) + R(-0.615, 0.13, 1.23, 0.15, 'psf');
    case 'keys': return R(-w / 2, -d / 2, w, d) + R(-0.615, 0, 1.23, 0.15, 'psf');
    case 'guitar-ac': case 'guitar-el': case 'guitar-bass': return P('M-0.17 -0.2 L0.17 -0.2 L0 0.2 Z') + C(0, 0, 0.16);
    case 'mic': return C(0, 0, 0.14) + C(0, 0, 0.05, 'psf');
    case 'boom': return C(0, -0.2, 0.14) + P('M0 -0.2 L0 0.45', 'psl') + C(0, 0.45, 0.05, 'psf');
    case 'wedge': return P('M-0.28 0.21 L0.28 0.21 L0.2 -0.21 L-0.2 -0.21 Z');
    case 'drums': return C(0, 0.15, 0.3) + C(-0.2, 0.12, 0.15) + C(0.2, 0.12, 0.165) + C(-0.52, -0.28, 0.2) + C(0.42, -0.3, 0.18) + C(0.75, -0.2, 0.18) + C(0.62, 0.35, 0.21) + C(-0.68, 0.3, 0.24);
    case 'power': return R(-0.12, -0.12, 0.24, 0.24, 'psf');
    case 'di': return R(-0.09, -0.09, 0.18, 0.18);
    default: return R(-w / 2, -d / 2, w, d);
  }
}
// persoon van boven: schouders, hoofd en kijkrichting (+z)
export const personSymbol = (k) => `<ellipse rx="${n(0.25 * k)}" ry="${n(0.13 * k)}" class="ps"/><circle r="${n(0.11 * k)}" class="psf"/>`;
