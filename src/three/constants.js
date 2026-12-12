// Gedeelde 3D-constanten
export const DEG = Math.PI / 180;

// Kwaliteitsstanden. Elke echte lamp (lichtpool) en elke schaduw kost veel van de grafische kaart;
// op Intel-Macs liep de GPU met veel lampen vast. Daarom zijn de aantallen bewust laag gehouden:
// de bundels zelf (haze) kosten weinig, alleen de lichtval op vloer/decor gebruikt de pool.
// retina = resolutie op een Retina-scherm (Mac zelf); daar gaf pixelRatio 1 een korrelig beeld
export const QUALITY = {
  low: { lights: 6, shadows: 0, shadowSize: 512, pixelRatio: 1, retina: 1.35, bloomRes: 0.45, fps: 30 },
  medium: { lights: 10, shadows: 0, shadowSize: 512, pixelRatio: 1.1, retina: 1.5, bloomRes: 0.5, fps: 40 },
  high: { lights: 20, shadows: 2, shadowSize: 1024, pixelRatio: 1.5, retina: 2, bloomRes: 0.5, fps: 60 },
};
