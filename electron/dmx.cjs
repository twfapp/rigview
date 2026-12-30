// RigView – DMX-ontvanger voor Art-Net en sACN (E1.31).
// Draait in het Electron main-proces en stuurt universes door naar het venster.
const dgram = require('dgram');
const os = require('os');

const ARTNET_PORT = 6454;
const SACN_PORT = 5568;
const ARTNET_ID = Buffer.from('Art-Net\0', 'ascii');
const OP_POLL = 0x2000;
const OP_POLLREPLY = 0x2100;
const OP_DMX = 0x5000;

// Netwerkkaarten waar DMX op binnen kan komen (geen loopback, VPN, AirDrop e.d.)
function usableCards(ifs = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifs)) {
    if (/^(lo|utun|awdl|llw|ap\d|gif|stf|ipsec|ppp|anpi)/.test(name)) continue;
    for (const i of list || []) if ((i.family === 'IPv4' || i.family === 4) && !i.internal) out.push({ name, address: i.address, netmask: i.netmask });
  }
  return out;
}
const inNet = (ip, card) => {
  const a = String(ip).split('.').map(Number), b = card.address.split('.').map(Number), m = card.netmask.split('.').map(Number);
  return a.every((v, k) => (v & m[k]) === (b[k] & m[k]));
};
// Welke kaart is het nu: 1) waar de DMX vandaan komt, 2) de kabel die RigView zelf goed zette, 3) een echte kaart (geen 169.254-adres)
function pickCard(cards, { source = '', prefer = '' } = {}) {
  return (source && cards.find((c) => c.address === source || inNet(source, c)))
    || (prefer && cards.find((c) => c.address === prefer))
    || cards.find((c) => !c.address.startsWith('169.254.')) || cards[0] || null;
}

class DmxReceiver {
  constructor(onFrame, onStatus) {
    this.onFrame = onFrame;      // (key, Uint8Array(512), meta)
    this.onStatus = onStatus;    // (status)
    this.artnet = null;
    this.sacn = null;
    this.sacnGroups = new Set();
    this.config = { artnet: true, sacn: false, iface: '0.0.0.0', sacnUniverses: [] };
    this.stats = { artnetPackets: 0, sacnPackets: 0, sources: {}, errors: [] };
    this.prefer = () => '';      // adres van de kabel die RigView zelf heeft ingesteld (main.cjs)
    this._lastFrom = null;
    this._lastStats = { a: 0, s: 0, t: Date.now() };
    this._statusTimer = setInterval(() => { this._syncGroups(); this._emitStatus(); }, 1000);
  }

  interfaces() {
    const out = [{ name: 'Automatisch', address: '0.0.0.0', now: this._auto() }];
    const ifs = os.networkInterfaces();
    for (const [name, list] of Object.entries(ifs)) {
      for (const i of list || []) {
        if (i.family === 'IPv4' || i.family === 4) out.push({ name, address: i.address, netmask: i.netmask, internal: i.internal });
      }
    }
    return out;
  }

  // vaste keuze van de gebruiker, alleen als die kaart er nog is; anders automatisch
  _fixed() { const a = this.config.iface; return a && a !== '0.0.0.0' && Object.values(os.networkInterfaces()).flat().some((i) => i.address === a) ? a : ''; }
  _auto() {
    const recent = this._lastFrom && Date.now() - this._lastFrom.at < 5000 ? this._lastFrom.ip : '';
    return pickCard(usableCards(), { source: recent, prefer: this.prefer() });
  }
  card() {
    const f = this._fixed();
    if (!f) { const c = this._auto(); return c && { ...c, auto: true }; }
    for (const [name, list] of Object.entries(os.networkInterfaces())) for (const i of list || []) if (i.address === f) return { name, address: f, auto: false };
    return null;
  }

  configure(cfg) {
    this.config = { ...this.config, ...cfg };
    this.stop();
    if (this.config.artnet) this._startArtnet();
    if (this.config.sacn) this._startSacn();
    this._emitStatus();
  }

  stop() {
    try { this.artnet && this.artnet.close(); } catch (e) {}
    try { this.sacn && this.sacn.close(); } catch (e) {}
    this.artnet = null; this.sacn = null; this.sacnGroups.clear();
  }

  _err(msg) {
    this.stats.errors.unshift(`${new Date().toLocaleTimeString()} ${msg}`);
    this.stats.errors = this.stats.errors.slice(0, 5);
  }

  // ---------- Art-Net ----------
  _startArtnet() {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (e) => { this._err(`Art-Net: ${e.message}`); this._emitStatus(); });
    sock.on('message', (msg, rinfo) => this._onArtnet(msg, rinfo));
    sock.bind(ARTNET_PORT, () => {
      try { sock.setBroadcast(true); } catch (e) {}
    });
    this.artnet = sock;
  }

  _onArtnet(msg, rinfo) {
    if (msg.length < 12 || !msg.subarray(0, 8).equals(ARTNET_ID)) return;
    const op = msg.readUInt16LE(8);
    if (op === OP_DMX) {
      if (msg.length < 18) return;
      const sub = msg[14];
      const net = msg[15] & 0x7f;
      const len = Math.min(512, msg.readUInt16BE(16));
      const portAddress = (net << 8) | sub; // 15-bit Art-Net port address
      const data = new Uint8Array(512);
      data.set(msg.subarray(18, 18 + len));
      this.stats.artnetPackets++;
      this._source(`Art-Net ${rinfo.address}`, portAddress);
      this.onFrame({ proto: 'artnet', universe: portAddress, data, from: rinfo.address });
    } else if (op === OP_POLL) {
      this._pollReply(rinfo);
    }
  }

  _pollReply(rinfo) {
    if (!this.artnet) return;
    const ip = this._localIpFor(rinfo.address);
    const b = Buffer.alloc(239);
    ARTNET_ID.copy(b, 0);
    b.writeUInt16LE(OP_POLLREPLY, 8);
    ip.split('.').forEach((p, i) => (b[10 + i] = Number(p)));
    b.writeUInt16LE(ARTNET_PORT, 14);
    b.writeUInt16BE(0x0001, 16);         // versie
    b[18] = 0; b[19] = 0;                // net / subnet
    b.writeUInt16BE(0x0000, 20);         // OEM
    b[23] = 0xd0;                        // status1
    b.write('RigView', 26, 'ascii');
    b.write('RigView 3D Visualizer', 44, 'ascii');
    b.writeUInt16BE(4, 172);             // 4 poorten
    for (let i = 0; i < 4; i++) { b[174 + i] = 0x80; b[186 + i] = i; } // output-poorten, universes 0..3
    b[200] = 0x00;                       // style: StNode
    try { this.artnet.send(b, 0, b.length, ARTNET_PORT, rinfo.address); } catch (e) {}
  }

  _localIpFor(remote) {
    const parts = remote.split('.').map(Number);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const i of list || []) {
        if (!(i.family === 'IPv4' || i.family === 4) || i.internal) continue;
        const a = i.address.split('.').map(Number), m = i.netmask.split('.').map(Number);
        if (a.every((v, k) => (v & m[k]) === (parts[k] & m[k]))) return i.address;
      }
    }
    return this.card()?.address || '127.0.0.1';
  }

  // ---------- sACN ----------
  _startSacn() {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (e) => { this._err(`sACN: ${e.message}`); this._emitStatus(); });
    sock.on('message', (msg, rinfo) => this._onSacn(msg, rinfo));
    sock.bind(SACN_PORT, () => {
      this.sacn = sock;
      this.setSacnUniverses(this.config.sacnUniverses);
    });
  }

  setSacnUniverses(list) {
    this.config.sacnUniverses = list;
    this._syncGroups();
  }

  // sACN-groepen aanmelden. Automatisch = op elke bruikbare kaart, zodat het ook werkt als de kabel er later in gaat
  // of het adres verandert (elke seconde nagekeken); vaste keuze = alleen op die kaart.
  _syncGroups() {
    if (!this.sacn) return;
    const fixed = this._fixed();
    const cards = fixed ? [fixed] : usableCards().map((c) => c.address);
    const want = new Set();
    for (const u of this.config.sacnUniverses) if (u >= 1 && u <= 63999) for (const c of cards) want.add(`239.255.${(u >> 8) & 255}.${u & 255}|${c}`);
    for (const k of this.sacnGroups) if (!want.has(k)) { try { this.sacn.dropMembership(...k.split('|')); } catch (e) { /* kaart is al weg */ } this.sacnGroups.delete(k); }
    for (const k of want) if (!this.sacnGroups.has(k)) {
      try { this.sacn.addMembership(...k.split('|')); this.sacnGroups.add(k); }
      catch (e) { const msg = `sACN groep ${k.replace('|', ' op ')}: ${e.message}`; if (msg !== this._lastJoinErr) { this._lastJoinErr = msg; this._err(msg); } }
    }
  }

  _onSacn(msg, rinfo) {
    if (msg.length < 126) return;
    if (msg.toString('ascii', 4, 13) !== 'ASC-E1.17') return;
    if (msg.readUInt32BE(18) !== 0x00000004) return;   // root vector: E1.31 data
    if (msg.readUInt32BE(40) !== 0x00000002) return;   // framing vector: DMP
    if (msg[117] !== 0x02) return;                     // DMP set property
    const universe = msg.readUInt16BE(113);
    const count = msg.readUInt16BE(123) - 1;          // minus startcode
    if (msg[125] !== 0) return;                        // alleen startcode 0
    const data = new Uint8Array(512);
    data.set(msg.subarray(126, 126 + Math.min(512, count)));
    this.stats.sacnPackets++;
    this._source(`sACN ${rinfo.address}`, universe);
    this.onFrame({ proto: 'sacn', universe, data, from: rinfo.address });
  }

  _source(name, uni) {
    const s = this.stats.sources[name] || (this.stats.sources[name] = { universes: new Set(), last: 0 });
    s.universes.add(uni);
    s.last = Date.now();
    this._lastFrom = { ip: name.split(' ')[1], at: s.last };
  }

  _emitStatus() {
    const now = Date.now();
    const dt = (now - this._lastStats.t) / 1000 || 1;
    const aRate = (this.stats.artnetPackets - this._lastStats.a) / dt;
    const sRate = (this.stats.sacnPackets - this._lastStats.s) / dt;
    this._lastStats = { a: this.stats.artnetPackets, s: this.stats.sacnPackets, t: now };
    const sources = Object.entries(this.stats.sources)
      .filter(([, s]) => now - s.last < 5000)
      .map(([name, s]) => ({ name, universes: [...s.universes].sort((a, b) => a - b) }));
    this.onStatus({
      artnet: !!this.artnet, sacn: !!this.sacn,
      artnetRate: Math.round(aRate), sacnRate: Math.round(sRate),
      card: this.card(), sources, errors: this.stats.errors, config: this.config,
    });
  }

  dispose() { clearInterval(this._statusTimer); this.stop(); }
}

module.exports = { DmxReceiver, usableCards, pickCard };
