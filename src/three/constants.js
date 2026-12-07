// Gedeelde 3D-constanten
export const DEG = Math.PI / 180;

// Kwaliteitsstanden: aantal echte lampen (lichtpool), schaduwen, resolutie
export const QUALITY = {
  low: { lights: 12, shadows: 0, shadowSize: 512, pixelRatio: 1, bloomRes: 0.5 },
  medium: { lights: 24, shadows: 3, shadowSize: 1024, pixelRatio: 1.5, bloomRes: 0.5 },
  high: { lights: 40, shadows: 6, shadowSize: 1024, pixelRatio: 2, bloomRes: 0.6 },
};
