// Silinx - a System's link decoders (#4699, docs/SPECIFICATION.md): a link's traffic decoded from the pins the
// co-simulation scheduler exchanges (core/bench-sim.js: a link's changes, [t, value, t, value…] in ps). A UART's bytes
// at a baud and a frame (data bits 5 to 8, parity N / E / O, stop bits 1 or 2, a System document's `8N1`), each with its
// time; a framing error (a stop bit at 0) and a parity error are the decoder's warnings, as the console says them. An
// SPI bus's transfers from its four lines (#5214: a byte each way, MOSI's and MISO's, at the mode's sampling edges while
// SS is low); a SCK faster than its interface says, a warning. An I²C bus's transfers from SCL and SDA (#5214: its
// address, read or write, its bytes, each ACK), SDA low while either end pulls it low; a SCL faster than its interface
// says and an address no peripheral acknowledged, its warnings. Isomorphic ES module, no DOM.

/** A frame's text read ('8N1', '7E2'): { bits, parity: 'N' | 'E' | 'O', stop }, or null. */
export function parseFrame(frame) {
  const m = /^([5-8])([NEO])([12])$/i.exec(String(frame ?? ''));
  return m ? { bits: Number(m[1]), parity: m[2].toUpperCase(), stop: Number(m[3]) } : null;
}

/** A UART frame's levels on its line, its start bit first (#6263: the AVR's, the RP2040's and the ESP32's transmitters):
 *  `byte`'s data bits, the least significant first, its parity bit (an even or odd count of ones with it; none for N),
 *  its stop bits; `f` parseFrame's ({ bits, parity, stop }). */
export function uartFrameBits(byte, { bits = 8, parity = 'N', stop = 1 } = {}) {
  const data = Array.from({ length: bits }, (_, i) => (byte >> i) & 1);
  const par = parity === 'N' ? [] : [data.reduce((a, x) => a ^ x, parity === 'O' ? 1 : 0)];
  return [0, ...data, ...par, ...Array(stop).fill(1)];
}

/** A line's level at `t` from the levels sent on it ([{ t, value }] in time order), `idle` before the first. */
export function lineLevelAt(sent, t, idle = 1) {
  let v = idle;
  for (const b of sent) { if (b.t > t) break; v = b.value; }
  return v;
}

// a time in ps as the console says it (µs, three decimals)
export const usText = (ps) => `${(ps / 1e6).toFixed(3)} µs`;
const hex = (b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`;

/**
 * A UART receiver on a line's changes (ps): feed([t, level, t, level…]) in time order, flush(now), then take() the
 * bytes: [{ t (the start bit's), byte, error: null | 'framing' | 'parity' }]. It samples each bit in its middle from the
 * start bit's falling edge; a start bit back at 1 in its middle is a glitch, not a frame; the first change is the line's
 * level at the start (a line low from the start, a break: nothing until it rises and falls). A level unknown (null) is
 * read as 1, the line's idle.
 */
export class UartLinkDecoder {
  constructor({ baud, frame = '8N1' }) {
    const f = parseFrame(frame);
    if (!(baud > 0)) throw new Error(`a UART's baud above 0, not '${baud}'`);
    if (!f) throw new Error(`'${frame}' is not a UART frame (8N1: data bits 5 to 8, parity N, E or O, stop bits 1 or 2)`);
    Object.assign(this, f, { baud, bit: 1e12 / baud, level: null, start: null, k: 0, v: 0, ones: 0, perr: false, out: [] });
    this.n = 1 + f.bits + (f.parity === 'N' ? 0 : 1) + f.stop;   // (the frame's bits, its start bit's too)
  }

  next() { return this.start == null ? null : this.start + (this.k + 0.5) * this.bit; }

  // the samples up to t (excluded), at the line's level before t
  sampleTo(t) {
    for (let s = this.next(); s != null && s < t; s = this.next()) {
      const L = this.level, k = this.k, parityAt = 1 + this.bits;
      if (k === 0) {
        if (L) { this.start = null; break; }   // (a glitch)
      } else if (k <= this.bits) { this.v |= L << (k - 1); this.ones += L; }
      else if (this.parity !== 'N' && k === parityAt) this.perr = ((this.ones + L) & 1) !== (this.parity === 'O' ? 1 : 0);
      else if (!L) { this.done('framing'); break; }   // (a stop bit at 0)
      if (k === this.n - 1) { this.done(this.perr ? 'parity' : null); break; }
      this.k++;
    }
  }

  done(error) {
    this.out.push({ t: this.start, byte: this.v, error });
    this.start = null;
  }

  feed(changes) {
    for (let i = 0; i + 1 < changes.length; i += 2) {
      const t = changes[i], L = changes[i + 1] === 0 ? 0 : 1;
      if (this.level == null) { this.level = L; continue; }
      this.sampleTo(t);
      if (this.start == null && this.level === 1 && L === 0) Object.assign(this, { start: t, k: 0, v: 0, ones: 0, perr: false });
      this.level = L;
    }
  }

  flush(now) { this.sampleTo(now + 1); }
  take() { return this.out.splice(0); }
}

/** A UART line's bytes ([{ t, byte, error }]) from its changes up to `end` (ps), at baud and frame. */
export function decodeUart(changes, { baud, frame = '8N1', end = Infinity }) {
  const d = new UartLinkDecoder({ baud, frame });
  d.feed(changes);
  d.flush(Number.isFinite(end) ? end : (changes.at(-2) ?? 0) + d.n * d.bit);
  return d.take();
}

/** A link's decoded bytes' warnings (its name `link`): a framing error, a parity error, each with its time. */
export function uartWarnings(link, bytes, { baud, frame = '8N1' }) {
  return bytes.filter((b) => b.error).map((b) => b.error === 'framing'
    ? `${link}: a framing error at ${usText(b.t)} (no stop bit at ${baud} baud, ${frame}): ${hex(b.byte)} received`
    : `${link}: a parity error at ${usText(b.t)} (${frame}): ${hex(b.byte)} received`);
}

/** A byte as the link inspector shows it: its hex, and its character when printable ('0x41 'A''). */
export const byteText = (b) => `${hex(b)}${b >= 0x20 && b < 0x7f ? ` '${String.fromCharCode(b)}'` : ''}`;

/**
 * The traffic of a scheduler's links (sys.links: each its `sent`, the changes at its source), decoded: [{ link, kind,
 * bytes, warnings }], a UART link at its baud and `frames[name]` ('8N1' by default), a wire's changes as they are.
 * `since` (a Map the caller keeps, #6247: a run's reports one after another, the System's host's): each UART link's bytes
 * new since the last call with it alone, its frame under way apart ({ bytes, tail, total: its bytes so far, the tail's
 * too, reset: true when it starts again from its first }), its warnings those of these bytes.
 */
export function linkTraffic(sys, { frames = {}, end = sys.now, since = null } = {}) {
  return [...sys.links.values()].map((l) => {
    if (l.kind !== 'uart') return { link: l.name, kind: l.kind, changes: sentOf(l) / 2, bytes: [], warnings: [] };
    const frame = frames[l.name] ?? '8N1', how = { baud: l.baud, frame };
    if (since) {
      const c = decoderOf(since, l, frame), reset = !c.said, bytes = fed(c, l), tail = tailOf(c, l, end);
      c.said = true; c.count += bytes.length;
      return { link: l.name, kind: 'uart', bytes, tail, total: c.count + tail.length, reset, warnings: uartWarnings(l.name, [...bytes, ...tail], how) };
    }
    const c = decoderOf(decoders, l, frame);
    for (const b of fed(c, l)) c.bytes.push(b);
    const bytes = [...c.bytes, ...tailOf(c, l, end)];
    return { link: l.name, kind: 'uart', bytes, warnings: uartWarnings(l.name, bytes, how) };
  });
}

// a UART link's bytes up to `end`, decoded as decodeUart does, but its changes fed once each (#6247: a run's report, each
// frame of the System Emulator's, decoded the link's whole history again): its decoder kept with the link (in `store`),
// made again when its baud, its frame or its changes (fewer: a run started again) changed; the frame under way at `end`
// flushed on a copy of it
const decoders = new WeakMap();
function decoderOf(store, l, frame) {
  let c = store.get(l);
  if (!c || c.baud !== l.baud || c.frame !== frame || c.fed > sentOf(l)) {
    c = { baud: l.baud, frame, fed: 0, d: new UartLinkDecoder({ baud: l.baud, frame }), bytes: [], count: 0, said: false };
    store.set(l, c);
  }
  return c;
}
// a link's changes so far, in entries: those it keeps no longer too (core/bench-sim.js forget, #10577), as `fed` counts
// them (a link made by hand has none dropped)
const sentOf = (l) => (l.dropped ?? 0) + l.sent.length;
// the bytes its changes new since the last give
function fed(c, l) {
  const all = sentOf(l);
  if (c.fed >= all) return [];
  c.d.feed(l.sent.slice(Math.max(0, c.fed - (l.dropped ?? 0))));   // (a decoder new since some were dropped: from those kept)
  c.fed = all - (all % 2);   // (its changes in pairs, [t, level]: a half pair fed with the next)
  return c.d.take();
}
// the frame under way at `end`, decoded on a copy of the decoder
function tailOf(c, l, end) {
  const tail = Object.assign(Object.create(UartLinkDecoder.prototype), c.d, { out: [] });
  tail.flush(Number.isFinite(end) ? end : (l.sent.at(-2) ?? 0) + tail.n * tail.bit);
  return tail.take();
}

// a line's level at t from its changes [t, level, …], asked at times that never go back: a cursor (each change passed
// once, not the list scanned from its start at every edge, #6246)
function levelsOf(ch) {
  let k = 0, v = null;
  return (t) => {
    for (; k < ch.length && ch[k] <= t; k += 2) v = ch[k + 1];
    return v;
  };
}

/**
 * An SPI bus read as its lines change (#5497): `lines` { sck, mosi, miso, ss } the changes [t, level, …] (ps), which may
 * grow between two calls (a link's `sent`); run(before) reads those before that time, once each, and take() gives the
 * transfers since the last. As decodeSpi reads them.
 */
export class SpiLinkDecoder {
  constructor({ sck = [], mosi = [], miso = [], ss = null }, { mode = 0, lsbFirst = false } = {}) {
    const cpol = mode >> 1, cpha = mode & 1;
    Object.assign(this, { sck, lsbFirst, edge: cpol ^ cpha ? 0 : 1, k: 2, cur: null, last: null, fastest: 0, out: [] });   // (edge: the level SCK goes to at a sampling edge)
    Object.assign(this, { ssAt: ss && levelsOf(ss), mosiAt: levelsOf(mosi), misoAt: levelsOf(miso) });
  }

  run(before = Infinity) {
    const { sck, ssAt } = this;
    for (; this.k < sck.length && sck[this.k] < before; this.k += 2) {
      const t = sck[this.k];
      if (this.last != null && t > this.last) this.fastest = Math.max(this.fastest, 1e12 / (2 * (t - this.last)));
      this.last = t;
      if (sck[this.k + 1] !== this.edge) continue;
      if (ssAt && ssAt(t) !== 0) { this.cur = null; continue; }
      const cur = (this.cur ??= { t, n: 0, mosi: 0, miso: 0 }), at = this.lsbFirst ? 1 << cur.n : 0x80 >> cur.n;
      if (this.mosiAt(t) === 1) cur.mosi |= at;
      if (this.misoAt(t) === 1) cur.miso |= at;
      if (++cur.n === 8) { this.out.push({ t: cur.t, end: t, mosi: cur.mosi, miso: cur.miso }); this.cur = null; }
    }
    return this;
  }

  take() { return this.out.splice(0); }
}

/**
 * An SPI bus's transfers from its lines' changes (ps) { sck, mosi, miso, ss } (miso, ss: none, read as 0 and selected):
 * [{ t (its first edge's), mosi, miso }] (bytes, MSB first unless lsbFirst), and its SCK's fastest rate (Hz). The bits
 * are read at the mode's sampling edges (mode 0 and 3 SCK rising, 1 and 2 falling) while SS is low; a transfer of fewer
 * than 8 bits (SS raised before its end) is dropped.
 */
export function decodeSpi(lines, how) {
  const d = new SpiLinkDecoder(lines, how).run();
  return { transfers: d.take().map(({ t, mosi, miso }) => ({ t, mosi, miso })), hz: Math.round(d.fastest) };
}

/** An SPI bus's warnings: its SCK faster than its interface says (its link's latency set by it). */
export const spiWarnings = (link, { hz, declared }) => (hz > declared * 1.01
  ? [`${link}: SCK at ${hz} Hz, faster than its interface's ${declared} Hz: its MISO may be read late (the interface's SCK rate at least the program's)`] : []);

// two open-drain lines read as they change (they may grow between two calls): run(before) adds to `out` the bus's level's
// changes before that time
class WiredAnd {
  constructor(a, b) { Object.assign(this, { a, b, i: 0, j: 0, va: null, vb: null, out: [] }); }

  run(before = Infinity) {
    const { a, b, out } = this;
    for (;;) {
      const t = Math.min(this.i < a.length ? a[this.i] : Infinity, this.j < b.length ? b[this.j] : Infinity);
      if (t === Infinity || t >= before) return out;
      for (; this.i < a.length && a[this.i] <= t; this.i += 2) this.va = a[this.i + 1];
      for (; this.j < b.length && b[this.j] <= t; this.j += 2) this.vb = b[this.j + 1];
      const v = this.va === 0 || this.vb === 0 ? 0 : 1;
      if (out.at(-1) !== v) out.push(t, v);
    }
  }
}

// two open-drain lines' changes [t, level, …] as the bus's level: low while either end pulls it low (null: released,
// the pull-up's 1)
export const wiredAnd = (a = [], b = []) => new WiredAnd(a, b).run();

/**
 * An I²C bus read as its lines change (#5497): { scl, sda, back } (`back`: the other end's SDA, when `sda` is one end's
 * alone), changes [t, level, …] (ps) which may grow between two calls; run(before) reads those before that time, once
 * each, and calls `onByte(t, transfer, data)` at each ninth bit (data: the byte's { byte, ack }; null: the address's).
 * `out`: the transfers ended; end() ends the one under way. As decodeI2c reads them.
 */
export class I2cLinkDecoder {
  constructor({ scl = [], sda = [], back = null }, { onByte = null } = {}) {
    const and = back && new WiredAnd(sda, back);
    Object.assign(this, { scl, sda: and ? and.out : sda, and, onByte, i: 0, j: 0, c: 1, d: 1, cur: null, bits: [], rise: null, fastest: 0, out: [] });
  }

  run(before = Infinity) {
    this.and?.run(before);
    const { scl, sda } = this;
    for (;;) {
      const tc = this.i < scl.length ? scl[this.i] : Infinity, td = this.j < sda.length ? sda[this.j] : Infinity, t = Math.min(tc, td);
      if (t === Infinity || t >= before) return this;
      if (tc <= td) { this.clock(t, scl[this.i + 1] === 0 ? 0 : 1); this.i += 2; }   // (SCL's first at a time)
      else { this.data(t, sda[this.j + 1] === 0 ? 0 : 1); this.j += 2; }
    }
  }

  clock(t, v) {
    const { cur, bits } = this;
    if (v === 1 && this.c === 0) {
      if (this.rise != null && t > this.rise) this.fastest = Math.max(this.fastest, 1e12 / (t - this.rise));
      this.rise = t;
      if (cur) bits.push(this.d);
      if (cur && bits.length === 9) {
        const byte = bits.slice(0, 8).reduce((b, x) => (b << 1) | x, 0), ack = bits[8] === 0, address = cur.addr == null;
        if (address) Object.assign(cur, { addr: byte >> 1, read: !!(byte & 1), ack });
        else cur.data.push({ byte, ack });
        this.bits = [];
        this.onByte?.(t, cur, address ? null : { byte, ack });
      }
    }
    this.c = v;
  }

  data(t, v) {
    if (this.c === 1 && this.d === 1 && v === 0) { this.end(); this.cur = { t, addr: null, read: false, ack: false, data: [] }; this.bits = []; }
    else if (this.c === 1 && this.d === 0 && v === 1) this.end();
    this.d = v;
  }

  end() { if (this.cur?.addr != null) this.out.push(this.cur); this.cur = null; return this; }
}

/**
 * An I²C bus's transfers from its lines' changes (ps) { scl, sda } (SDA the bus's, both ends': wiredAnd): [{ t (its
 * START's), addr (7 bits), read, ack (the address acknowledged), data: [{ byte, ack }] }] and its SCL's fastest rate
 * (Hz). A transfer is from a START (SDA falling while SCL is high) to the next START or a STOP (SDA rising while SCL is
 * high); each bit read as SCL rises, each byte's ninth bit its ACK (SDA low); a byte cut short is dropped.
 */
export function decodeI2c({ scl = [], sda = [] }) {
  const d = new I2cLinkDecoder({ scl, sda }).run().end();
  return { transfers: d.out, hz: Math.round(d.fastest) };
}

/** An I²C bus's warnings: its SCL faster than its interface says (its link's latency set by it); an address no
 *  peripheral acknowledged. */
export function i2cWarnings(link, { hz, declared, transfers = [] }) {
  const out = hz > declared * 1.01 ? [`${link}: SCL at ${hz} Hz, faster than its interface's ${declared} Hz: its peripheral's answers may be read late (the interface's SCL rate at least the program's)`] : [];
  const nack = new Map();
  for (const x of transfers) if (!x.ack) nack.set(x.addr, (nack.get(x.addr) ?? 0) + 1);
  for (const [a, n] of nack) out.push(`${link}: no peripheral acknowledged the address 0x${a.toString(16).padStart(2, '0')} (${n} time(s))`);
  return out;
}
