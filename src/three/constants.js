// Gedeelde 3D-constanten
export const DEG = Math.PI / 180;

// Kwaliteitsstanden. Elke echte lamp (lichtpool) en elke schaduw kost veel van de grafische kaart;
// op Intel-Macs liep de GPU met veel lampen vast. Daarom zijn de aantallen bewust laag gehouden:
// de bundels zelf (haze) kosten weinig, alleen de lichtval op vloer/decor gebruikt de pool.
export const QUALITY = {
  low: { lights: 6, shadows: 0, shadowSize: 512, pixelRatio: 1, bloomRes: 0.35, fps: 30 },
  medium: { lights: 12, shadows: 0, shadowSize: 512, pixelRatio: 1.25, bloomRes: 0.45, fps: 40 },
  high: { lights: 20, shadows: 2, shadowSize: 1024, pixelRatio: 1.5, bloomRes: 0.5, fps: 60 },
};
