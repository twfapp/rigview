// Stuurt een test-Art-Net signaal naar RigView (zonder console).
// Gebruik: node test/send-artnet.cjs [ip] [universe(0-based)]
const dgram = require('dgram');
const ip = process.argv[2] || '127.0.0.1';
const uni = Number(process.argv[3] || 0);
const sock = dgram.createSocket('udp4');
sock.bind(() => sock.setBroadcast(true));
let seq = 0, t = 0;
function packet(universe, data) {
  const b = Buffer.alloc(18 + 512);
  b.write('Art-Net\0', 0, 'ascii');
  b.writeUInt16LE(0x5000, 8);
  b.writeUInt16BE(14, 10);
  b[12] = (seq = (seq % 255) + 1);
  b[13] = 0;
  b[14] = universe & 0xff;
  b[15] = (universe >> 8) & 0x7f;
  b.writeUInt16BE(512, 16);
  Buffer.from(data).copy(b, 18);
  return b;
}
setInterval(() => {
  t += 1 / 30;
  const d = new Uint8Array(512);
  // alle kanalen zacht laten 'ademen' zodat je in de DMX-monitor iets ziet
  for (let i = 0; i < 512; i++) d[i] = Math.round(127 + 127 * Math.sin(t + i * 0.15));
  sock.send(packet(uni, d), 6454, ip);
}, 1000 / 30);
console.log(`Art-Net test naar ${ip}, universe ${uni} (Ctrl+C om te stoppen)`);
