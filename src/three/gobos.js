// RigView – gobo-afbeeldingen laden als textuur (SVG/PNG uit de bibliotheek, of data-URL uit GDTF).
// Wit = licht door, zwart = tegengehouden. Alles wordt naar 1024×1024 grijswaarden omgezet (met mipmaps).
import * as THREE from 'three';

const cache = new Map();

function toTexture(img) {
  const c = document.createElement('canvas');
  const N = 1024;
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  // gobo's zijn rond: cirkelvormig masker
  g.save();
  g.beginPath(); g.arc(N / 2, N / 2, N / 2 - 4, 0, Math.PI * 2); g.clip();
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, N, N);
  g.restore();
  const d = g.getImageData(0, 0, N, N);
  let sum = 0;
  for (let i = 0; i < d.data.length; i += 4) sum += d.data[i];
  const avg = sum / (d.data.length / 4);
  // als het overwegend donker is maar er wel patroon is, laten we het zo; anders niets doen
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.userData = { avg };
  return t;
}

// QLC+-gobo's zijn vormen op een transparante achtergrond. Sommige tekenen het metaal (een dichte
// schijf met gaten), andere tekenen het lichtpatroon. Heuristiek: bedekken de vormen meer dan de helft
// van de cirkel, dan is het metaal en is transparant = licht; anders zijn de vormen zelf het licht.
// Bestanden die eindigen op .metal.svg tekenen altijd het metaal (eigen overgetrokken gobo's).
function drawQlc(img, forceMetal = false) {
  const c = document.createElement('canvas');
  const N = 1024;
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N);
  let cover = 0, inside = 0;
  for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) {
    if ((x - N / 2) ** 2 + (y - N / 2) ** 2 > (N * 0.469) ** 2) continue;
    inside++;
    if (d.data[(y * N + x) * 4 + 3] > 128) cover++;
  }
  const shapesAreMetal = forceMetal || cover / Math.max(1, inside) > 0.5;
  // Buiten de getekende schijf is het metaal (anders een dun lichtrandje rond de gobo). Straal van de schijf:
  // per richting van buiten naar binnen tot de eerste dekkende pixel, daarvan de mediaan.
  let rr = Infinity;
  if (shapesAreMetal) {
    const rs = [];
    for (let k = 0; k < 72; k++) {
      const an = (k / 72) * Math.PI * 2, cx = Math.cos(an), cy = Math.sin(an);
      for (let r = N / 2 - 1; r > N * 0.3; r--) {
        const x = Math.round(N / 2 + cx * r), y = Math.round(N / 2 + cy * r);
        if (d.data[(y * N + x) * 4 + 3] > 128) { rs.push(r); break; }
      }
    }
    rs.sort((a, b) => a - b);
    const rMed = rs.length > 36 ? rs[rs.length >> 1] : N * 0.462;
    rr = (Math.min(rMed, N * 0.49) - 1) ** 2;
  }
  for (let i = 0; i < d.data.length; i += 4) {
    if (rr < Infinity) { const p = i / 4, x = p % N, y = (p / N) | 0; if ((x - N / 2) ** 2 + (y - N / 2) ** 2 > rr) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 0; d.data[i + 3] = 255; continue; } }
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
    entry.tex = toTexture(drawQlc(img, /\.metal\.svg$/i.test(src))); // ook GDTF: wit op zwart, of zwart metaal op transparant
    entry.ready = true;
  };
  img.onerror = () => { entry.failed = true; };
  img.src = src.startsWith('data:') ? src : `./gobos/${src}`;
  return entry;
}
