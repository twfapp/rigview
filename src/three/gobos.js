// RigView – gobo-afbeeldingen laden als textuur (SVG/PNG uit de bibliotheek, of data-URL uit GDTF).
// Wit = licht door, zwart = tegengehouden. Alles wordt naar 512×512 grijswaarden omgezet.
import * as THREE from 'three';

const cache = new Map();

function toTexture(img) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  // gobo's zijn rond: cirkelvormig masker
  g.save();
  g.beginPath(); g.arc(256, 256, 252, 0, Math.PI * 2); g.clip();
  g.drawImage(img, 0, 0, 512, 512);
  g.restore();
  // SVG's uit QLC+ zijn zwart op transparant → omzetten naar wit-is-licht
  const d = g.getImageData(0, 0, 512, 512);
  let sum = 0;
  for (let i = 0; i < d.data.length; i += 4) sum += d.data[i];
  const avg = sum / (d.data.length / 4);
  // als het overwegend donker is maar er wel patroon is, laten we het zo; anders niets doen
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData = { avg };
  return t;
}

// QLC+-gobo's zijn vormen op een transparante achtergrond. Sommige tekenen het metaal (een dichte
// schijf met gaten), andere tekenen het lichtpatroon. Heuristiek: bedekken de vormen meer dan de helft
// van de cirkel, dan is het metaal en is transparant = licht; anders zijn de vormen zelf het licht.
function drawQlc(img) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, 512, 512);
  const d = g.getImageData(0, 0, 512, 512);
  let cover = 0, inside = 0;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    if ((x - 256) ** 2 + (y - 256) ** 2 > 240 ** 2) continue;
    inside++;
    if (d.data[(y * 512 + x) * 4 + 3] > 128) cover++;
  }
  const shapesAreMetal = cover / Math.max(1, inside) > 0.5;
  for (let i = 0; i < d.data.length; i += 4) {
    const a = d.data[i + 3] / 255;
    const lum = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 765;
    const shape = a * (1 - lum); // donkere, dekkende vorm
    const v = Math.round(255 * (shapesAreMetal ? 1 - shape : Math.max(shape, a * lum)));
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}

export function goboTexture(src) {
  if (!src) return null;
  if (cache.has(src)) return cache.get(src);
  const entry = { tex: null, ready: false };
  cache.set(src, entry);
  const img = new Image();
  img.onload = () => {
    const isData = src.startsWith('data:');
    entry.tex = toTexture(drawQlc(img)); // ook GDTF: wit op zwart, of zwart metaal op transparant
    entry.ready = true;
  };
  img.onerror = () => { entry.failed = true; };
  img.src = src.startsWith('data:') ? src : `./gobos/${src}`;
  return entry;
}
