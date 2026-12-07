// Intern testpatroon: maakt DMX voor alle gepatchte fixtures, alsof er een console aangesloten is.
import { fixtures, getType, emit } from './store.js';
import { ingestFrames } from './dmx.js';

export const testPattern = {
  running: false,
  _raf: 0,
  toggle() { this.running ? this.stop() : this.start(); },
  start() {
    this.running = true;
    const t0 = performance.now();
    const tick = () => {
      if (!this.running) return;
      const t = (performance.now() - t0) / 1000;
      const unis = new Map();
      const list = fixtures().filter((f) => f.universe && f.address).sort((a, b) => (a.fid || 0) - (b.fid || 0));
      list.forEach((f, idx) => {
        const type = getType(f.typeId);
        let buf = unis.get(f.universe);
        if (!buf) { buf = new Uint8Array(512); unis.set(f.universe, buf); }
        const ph = idx * 0.35;
        const hue = (t * 0.08 + idx * 0.07) % 1;
        const [r, g, b] = hsv(hue, 1, 1);
        const pan = 0.5 + 0.12 * Math.sin(t * 0.6 + ph);
        const tilt = 0.5 + 0.1 * Math.sin(t * 0.9 + ph * 1.3) + 0.06;
        const dim = 0.65 + 0.35 * Math.sin(t * 1.2 + ph);
        type.channels.forEach((c, i) => {
          const a = f.address - 1 + i;
          if (a >= 512) return;
          let v = 0;
          switch (c.attr) {
            case 'intensity': v = dim * 255; break;
            case 'intensityFine': v = 0; break;
            case 'red': v = r * 255; break;
            case 'green': v = g * 255; break;
            case 'blue': v = b * 255; break;
            case 'white': v = 0; break;
            case 'cyan': v = (1 - r) * 255; break;
            case 'magenta': v = (1 - g) * 255; break;
            case 'yellow': v = (1 - b) * 255; break;
            case 'pan': v = Math.floor(pan * 65535) >> 8; break;
            case 'panFine': v = Math.floor(pan * 65535) & 255; break;
            case 'tilt': v = Math.floor(tilt * 65535) >> 8; break;
            case 'tiltFine': v = Math.floor(tilt * 65535) & 255; break;
            case 'zoom': v = (0.3 + 0.3 * Math.sin(t * 0.4 + ph)) * 255; break;
            case 'shutter': {
              const map = type.shutterMap || [[0, 255, 'open']];
              const open = map.find((m) => m[2] === 'open');
              v = open ? open[0] + 1 : 255; break;
            }
            case 'colorWheel': v = type.wheel ? type.wheel[1 + (Math.floor(t / 3 + idx) % 8)].from + 2 : 0; break;
            default: v = 0;
          }
          buf[a] = Math.max(0, Math.min(255, Math.round(v)));
        });
      });
      ingestFrames([...unis.entries()].map(([u, data]) => ({ proto: 'test', universe: u, data, from: 'intern' })));
      this._raf = requestAnimationFrame(tick);
    };
    tick();
    emit('test-pattern', true);
  },
  stop() { this.running = false; cancelAnimationFrame(this._raf); emit('test-pattern', false); },
};

function hsv(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}
