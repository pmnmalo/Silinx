// The RA4M1's I²C bus interfaces in the Cortex-M emulator (#10124; packages/silinx-cortexm/src/ra4m1-iic.js) against the figures
// of its hardware manual (R01UH0887, section 29): the registers after a reset, the transfer rates (29.2.16's expressions, on the
// settings of tables 29.6 to 29.8), the conditions' times (29.11), a master's write and read (figures 29.7 to 29.14), a NACK, the
// low-holds (29.9), a slave's (29.3.5, 29.3.6) and its addresses (29.7), an arbitration (29.10), a clock stretched, the timeout, the
// extra clock, the events; what is lost or prohibited, said once. The bus: both IICs and a device of the test's own on two lines
// with their pull-ups, its bytes read by a decoder of the test's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRa4m1 } from '../packages/silinx-cortexm/src/index.js';
import { EVENTS, PSEL } from '../packages/silinx-cortexm/src/ra4m1-maps.js';

const O = { CR1: 0, CR2: 1, MR1: 2, MR2: 3, MR3: 4, FER: 5, SER: 6, IER: 7, SR1: 8, SR2: 9, SARL0: 10, SARU0: 11, SARL1: 12, SARU1: 13, SARL2: 14, SARU2: 15, BRL: 16, BRH: 17, DRT: 18, DRR: 19 };
const ST = 2, RS = 4, SP = 8, BBSY = 0x80;
const AL = 2, START = 4, STOP = 8, NACKF = 0x10, RDRF = 0x20, TEND = 0x40, TDRE = 0x80, TMOF = 1;
const PINS = [{ SCL: 'P400', SDA: 'P401' }, { SCL: 'P100', SDA: 'P101' }];
const log = (soc) => soc.cpu.log.map((l) => l.message);

/** The part at `b .` on HOCO, 48 MHz (PCLKB by `div`, 24 MHz), its IICs on, their pins on one bus with pull-ups (`pull`). */
function iic({ div = 0x10010100, pull = 1 } = {}) {
  const soc = createRa4m1(), words = new Uint32Array([0x20008000, 9, 0xe7fee7fe]);
  soc.load({ segments: [{ address: 0x404, bytes: Uint8Array.of(0xff, 0xce, 0xff, 0xff) }, { address: 0, bytes: new Uint8Array(words.buffer) }] });
  const w = (a, size, v) => soc.bus.write(a, size, v);
  w(0x4001e3fe, 2, 0xa503); w(0x4001e0a0, 1, 0); w(0x4001e031, 1, 1); w(0x4001e020, 4, div); w(0x4001e026, 1, 0);
  w(0x40047000, 4, 0xfffffcff);
  w(0x40040d03, 1, 0); w(0x40040d03, 1, 0x40);
  const t = { soc, events: [], edges: [], drives: [{ SCL: 1, SDA: 1 }, { SCL: 1, SDA: 1 }, { SCL: 1, SDA: 1 }], line: { SCL: 1, SDA: 1 }, device: null };
  // the wired AND of the three
  const settle = (l, at) => {
    const v = t.drives.every((d) => d[l]) ? 1 : 0, was = t.line[l];
    t.line[l] = v;
    if (v !== was) t.edges.push([l, v, at / soc.psPerCycle]);
    PINS.forEach((p, n) => { const others = t.drives.every((d, k) => k === n || d[l]); soc.setInput(p[l], others ? (pull ? 1 : null) : 0); });
    if (v !== was) t.device?.edge(l, v);
  };
  soc.onChange((pin, v, at) => PINS.forEach((p, n) => { for (const l of ['SCL', 'SDA']) if (p[l] === pin) { t.drives[n][l] = v ?? 1; settle(l, at); } }));
  t.pull = (l, v) => { if (t.drives[2][l] !== v) { t.drives[2][l] = v; settle(l, soc.time); } };
  for (const p of PINS) for (const [l, pin] of Object.entries(p)) { w(0x40040800 + 0x40 * Number(pin[1]) + 4 * Number(pin.slice(2)), 4, 0x07010000); settle(l, 0); }
  t.set = (n, regs) => { for (const [r, v] of Object.entries(regs)) w(0x40053000 + 0x100 * n + O[r], 1, v); };
  t.get = (n, r) => soc.bus.read(0x40053000 + 0x100 * n + O[r], 1);
  t.or = (n, r, v) => t.set(n, { [r]: t.get(n, r) | v });
  t.run = (cycles) => soc.runTo(soc.ps + cycles * soc.psPerCycle);
  /** Run until flag `f` of ICSR2 is 1. */
  t.until = (n, f) => { for (let k = 0; k < 4000; k++) { if (t.get(n, 'SR2') & f) return; t.run(20); } throw new Error(`IIC${n}: no flag 0x${f.toString(16)}: ICSR2 0x${t.get(n, 'SR2').toString(16)}, ICCR2 0x${t.get(n, 'CR2').toString(16)}; ${log(soc)}`); };
  t.clear = (n, f) => { t.get(n, 'SR2'); t.set(n, { SR2: 0xff & ~f }); };
  const event = soc.icu.event.bind(soc.icu);
  soc.icu.event = (e, keep) => { t.events.push(Object.keys(EVENTS).find((k) => EVENTS[k] === e)); event(e, keep); };
  /** 29.3.2's initial settings: 100 kbps or so, no noise filter unless asked. */
  t.init = (n, regs = {}) => { t.set(n, { CR1: 0x1f, FER: 0x72 }); t.set(n, { CR1: 0x5f }); t.set(n, { CR1: 0xdf, MR1: 0x28, BRL: 0xff, BRH: 0xfc, ...regs }); t.set(n, { CR1: 0x9f }); };
  /** A master's start and address, as figure 29.6 has it. */
  t.start = (n, byte) => { t.set(n, { CR2: ST }); t.until(n, TDRE); t.set(n, { DRT: byte }); };
  t.write = (n, ...bytes) => { for (const b of bytes) { t.until(n, TDRE); t.set(n, { DRT: b }); } t.until(n, TEND); };
  t.end = (n) => { t.clear(n, STOP); t.or(n, 'CR2', SP); t.until(n, STOP); t.clear(n, STOP | NACKF); t.run(1000); };
  return t;
}

/** The transfers on the bus, from its edges alone: ['S', [byte, ack]…, 'P']. */
function decode(edges) {
  const out = []; let scl = 1, sda = 1, bits = null;
  for (const [l, v] of edges) {
    if (l === 'SCL') { scl = v; if (v && bits) { bits.push(sda); if (bits.length === 9) { out.push([bits.slice(0, 8).reduce((a, b) => a * 2 + b, 0), bits[8]]); bits = []; } } } else {
      sda = v;
      if (scl) { out.push(v ? 'P' : 'S'); bits = v ? null : []; }
    }
  }
  return out;
}

/** A device of the test's own at `address`: it acknowledges, keeps what it is sent, and sends `data`; `slow`: SCL held low after each
 *  byte for that many cycles; `nack`: the byte it refuses. */
function device(t, address, { data = [], slow = 0, nack = -1 } = {}) {
  const d = { got: [], bits: null, on: false, read: false, n: 0, sent: 0, out: 0 };
  const byteOut = () => { d.out = data[d.sent++] ?? 0xff; };
  d.edge = (l, v) => {
    if (l === 'SDA') { if (t.line.SCL) { d.bits = v ? null : []; d.on = false; d.first = !v; d.read = false; t.pull('SDA', 1); } return; }
    if (!d.bits) return;
    if (v) { d.bits.push(t.line.SDA); return; }
    const k = d.bits.length;
    if (k === 8) {
      const byte = d.bits.reduce((a, b) => a * 2 + b, 0);
      if (d.first) { d.on = byte >> 1 === address; d.wants = d.on && !!(byte & 1); } else if (d.on && !d.read) d.got.push(byte);
      if (d.on && !d.read && !(d.got.length - 1 === nack && !d.first)) t.pull('SDA', 0); else t.pull('SDA', 1);
    } else if (k === 9) {
      const acked = d.bits[8] === 0;
      d.bits = []; d.first = false;
      if (d.read && !acked) d.on = false;
      d.read = d.on && (d.read || d.wants);
      if (d.read) byteOut();
      if (d.on && slow) { t.pull('SCL', 0); d.free = t.soc.time + slow * t.soc.psPerCycle; }
      t.pull('SDA', d.read ? d.out >> 7 & 1 : 1);
    } else if (d.read && k) t.pull('SDA', d.out >> (7 - k) & 1);
  };
  t.device = d;
  if (slow) { const run = t.run; t.run = (c) => { run(c); if (d.free && t.soc.ps >= d.free) { d.free = 0; t.pull('SCL', 1); } }; }
  return d;
}

test('#10124 the IICs after a reset (29.2); stopped by MSTPCRB, said; their pins (PSEL 7) of open drain', () => {
  const t = iic();
  assert.deepEqual(['CR1', 'CR2', 'MR1', 'MR2', 'MR3', 'FER', 'SER', 'IER', 'SR1', 'SR2', 'SARL0', 'SARU0', 'BRL', 'BRH', 'DRT', 'DRR'].map((r) => t.get(0, r)), [0x1f, 0, 8, 6, 0, 0x72, 9, 0, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0]);
  const pins = Object.entries(PSEL).filter(([, f]) => f[7]).map(([p, f]) => `${p} ${f[7].join(' ')}`).sort();
  assert.deepEqual(pins, ['P100 IIC1 SCL', 'P101 IIC1 SDA', 'P204 IIC0 SCL', 'P205 IIC1 SCL', 'P206 IIC1 SDA', 'P400 IIC0 SCL', 'P401 IIC0 SDA', 'P407 IIC0 SDA', 'P408 IIC0 SCL']);
  assert.deepEqual(log(t.soc), []);
  const stepped = () => t.soc.iics.filter((p) => t.soc.peripherals.includes(p)).length;   // (by the clock: while its module is on)
  assert.equal(stepped(), 2);
  t.soc.bus.write(0x40047000, 4, 0xffffffff);
  assert.equal(stepped(), 0);
  assert.equal(t.get(0, 'BRL'), 0);
  assert.deepEqual(log(t.soc), ["IIC0 read while its module is stopped (MSTPCRB's bit 9 is 1): it reads 0"]);
});

test('#10124 the rates of tables 29.6 to 29.8 by their expressions, at PCLKB 32 MHz\'s counts: no rise nor fall time on the bench', () => {
  // [BRH, BRL, CKS, SCLE, stages, the period in IICφ by its expression, its high part]
  for (const [brh, brl, cks, scle, nf, period, high] of [[15, 18, 3, 0, 0, 35, 16], [9, 20, 1, 0, 0, 31, 10], [14, 17, 3, 1, 0, 35, 16], [8, 19, 1, 1, 0, 31, 10], [12, 15, 3, 1, 2, 35, 16], [6, 17, 1, 1, 2, 31, 10], [20, 25, 0, 1, 0, 51, 23], [20, 25, 0, 1, 3, 57, 26]]) {
    const t = iic();
    device(t, 0x42);
    t.init(0, { MR1: 8 | cks << 4, BRH: 0xe0 | brh, BRL: 0xe0 | brl, FER: 0x12 | (scle ? 0x40 : 0) | (nf ? 0x20 : 0), MR3: nf ? nf - 1 : 0 });
    t.start(0, 0x84);
    t.until(0, TEND);
    const scl = t.edges.filter(([l]) => l === 'SCL'), up = scl.filter(([, v]) => v).map(([, , at]) => at), down = scl.filter(([, v]) => !v).map(([, , at]) => at);
    const phi = 2 * 2 ** cks;   // (IICφ in the core's cycles: PCLKB is half of ICLK)
    for (let i = 1; i < 8; i++) assert.ok(Math.abs(up[i] - up[i - 1] - period * phi) < 0.01 && Math.abs(down[i + 1] - up[i] - high * phi) < 0.01, `${[brh, brl, cks, scle, nf]}: ${(up[i] - up[i - 1]) / phi}`);
    assert.deepEqual(log(t.soc), []);
  }
});

test('#10124 a master\'s write (figures 29.7, 29.9): the conditions\' times by ICBRH and ICBRL (29.11), the flags, the low-hold until ICDRT is written, the bus free after ICBRL', () => {
  const t = iic(), d = device(t, 0x42), phi = 8, H = 30 * phi, L = 33 * phi;   // (BRH 28, BRL 31, CKS 2: + 2 each)
  t.init(0, { FER: 0x52 });
  t.set(0, { CR2: ST });
  assert.deepEqual([t.get(0, 'CR2'), t.get(0, 'SR2')], [0xe0, START | TDRE]);
  t.run(5000);
  assert.deepEqual([t.line, t.edges.map(([l, v]) => [l, v])], [{ SCL: 0, SDA: 0 }, [['SDA', 0], ['SCL', 0]]], 'held low: nothing to send');
  assert.ok(Math.abs(t.edges[1][2] - t.edges[0][2] - H) < 0.01);
  t.set(0, { DRT: 0x84 });
  assert.equal(t.get(0, 'SR2'), START | TDRE);
  t.set(0, { DRT: 0xa5 });
  assert.equal(t.get(0, 'SR2'), START);
  t.until(0, TDRE);
  t.write(0, 0x3c);
  assert.deepEqual([t.get(0, 'SR2'), t.get(0, 'MR3')], [START | TDRE | TEND, 0]);
  t.run(5000);
  assert.equal(t.line.SCL, 0);
  t.edges.length = 0;
  t.set(0, { CR2: t.get(0, 'CR2') | SP });
  t.until(0, STOP);
  assert.deepEqual([t.get(0, 'CR2'), t.get(0, 'SR2')], [BBSY, STOP]);
  assert.deepEqual(t.edges.map(([l, v]) => [l, v]), [['SDA', 0], ['SCL', 1], ['SDA', 1]]);
  assert.ok(Math.abs(t.edges[2][2] - t.edges[1][2] - H) < 0.01);
  const at = t.edges[2][2];
  while (t.get(0, 'CR2') & BBSY) t.run(1);
  assert.ok(Math.abs(t.soc.ps / t.soc.psPerCycle - at - L) < 4, `${t.soc.ps / t.soc.psPerCycle - at}`);
  assert.deepEqual([d.got, log(t.soc)], [[0xa5, 0x3c], []]);
});

test('#10124 a master\'s read (29.3.4): the address\'s RDRF, its dummy read, WAIT and the NACK of the last byte; after a restart condition; one byte alone', () => {
  const t = iic(), d = device(t, 0x42, { data: [0x11, 0x82, 0xf3, 0x44] });
  t.init(1);
  t.start(1, 0x84);
  t.write(1, 0x07);
  t.clear(1, START);
  t.or(1, 'CR2', RS);
  t.until(1, START);
  assert.equal(t.get(1, 'CR2') & RS, 0);
  t.set(1, { DRT: 0x85 });
  t.until(1, RDRF);
  assert.deepEqual([t.get(1, 'CR2'), t.get(1, 'SR2')], [0xc0, START | RDRF]);
  t.run(5000);
  assert.equal(t.line.SCL, 0, 'held until the dummy read');
  const next = () => { t.until(1, RDRF); return t.get(1, 'DRR'); };
  next();
  const got = [next()];
  t.until(1, RDRF);
  t.or(1, 'MR3', 0x40);   // (WAIT, before the byte before the last is read)
  got.push(t.get(1, 'DRR'));
  t.until(1, RDRF);
  t.or(1, 'MR3', 0x10); t.or(1, 'MR3', 8);
  got.push(t.get(1, 'DRR'));
  t.until(1, RDRF);
  t.run(3000);
  assert.equal(t.line.SCL, 0, 'WAIT holds after the 9th clock');
  t.or(1, 'CR2', SP);
  t.run(3000);
  assert.equal(t.line.SCL, 0, 'until ICDRR is read');
  got.push(t.get(1, 'DRR'));
  t.until(1, STOP);
  assert.deepEqual([got, d.got, t.get(1, 'MR3') & 8], [[0x11, 0x82, 0xf3, 0x44], [0x07], 0]);
  assert.deepEqual(decode(t.edges), ['S', [0x84, 0], [0x07, 0], 'S', [0x85, 0], [0x11, 0], [0x82, 0], [0xf3, 0], [0x44, 1], 'P']);
  // one byte (figure 29.10): WAIT and the NACK before the dummy read
  t.clear(1, STOP); t.set(1, { MR3: 0 }); t.run(2000); t.edges.length = 0; d.sent = 0;
  t.start(1, 0x85);
  t.until(1, RDRF);
  t.set(1, { MR3: 0x50 }); t.set(1, { MR3: 0x58 });
  next();
  t.until(1, RDRF);
  t.or(1, 'CR2', SP);
  assert.equal(t.get(1, 'DRR'), 0x11);
  t.until(1, STOP);
  assert.deepEqual(decode(t.edges), ['S', [0x85, 0], [0x11, 1], 'P']);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 a NACK (29.9.2): the transfer suspended, TDRE kept at 0 with a byte waiting; a stop, the flag cleared; NACKE 0 goes on; a read\'s address refused', () => {
  const t = iic(), d = device(t, 0x42, { nack: 1 });
  t.init(0);
  t.start(0, 0x20);
  t.set(0, { DRT: 0x55 });
  t.until(0, NACKF);
  assert.deepEqual([t.get(0, 'SR2'), t.get(0, 'MR3')], [START | NACKF, 4]);
  t.run(5000);
  assert.deepEqual(t.line, { SCL: 0, SDA: 1 });
  t.end(0);
  assert.deepEqual([t.get(0, 'SR2'), t.get(0, 'CR2')], [0, 0]);
  t.start(0, 0x85 - 1);
  t.write(0, 1, 2);
  assert.equal(t.get(0, 'SR2') & NACKF, NACKF);
  t.end(0);
  t.start(0, 0x21);
  t.until(0, RDRF);
  assert.equal(t.get(0, 'SR2'), START | NACKF | RDRF);
  t.end(0);
  t.get(0, 'DRR');
  assert.deepEqual(decode(t.edges), ['S', [0x20, 1], 'P', 'S', [0x84, 0], [1, 0], [2, 1], 'P', 'S', [0x21, 1], 'P']);
  t.edges.length = 0; d.got.length = 0;
  t.set(0, { FER: 0x62 });
  t.start(0, 0x84);
  t.write(0, 1, 2, 3);
  assert.equal(t.get(0, 'SR2') & NACKF, 0);
  t.end(0);
  assert.deepEqual(decode(t.edges), ['S', [0x84, 0], [1, 0], [2, 1], [3, 0], 'P']);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 SDA\'s output delay (29.5): SDA after SCL\'s fall by it, before SCL\'s rise when both come at one time (a delay over 29.2.4\'s limit); a longer one\'s false conditions', () => {
  // (SCL low for BRL + 3 = 7 IICφ; SDA after 1 PCLKB, an IICφ here, + SDDL)
  const sent = (sddl) => { const t = iic(); t.init(0, { FER: 0x52, MR1: 8, BRL: 0xe4, BRH: 0xf4, MR2: 6 | sddl << 4 }); t.start(0, 0xa4); t.run(2000); return t; };
  for (const sddl of [0, 3, 6]) {
    const t = sent(sddl), falls = t.edges.filter(([l, v]) => l === 'SCL' && !v).map((e) => e[2]).slice(1, 8), rises = t.edges.filter(([l, v]) => l === 'SCL' && v).map((e) => e[2]).slice(1, 8);
    // (from the second bit on: the first waits for ICDRT; 0xa4 changes SDA five times more, up to its eighth)
    const after = t.edges.filter(([l, , e]) => l === 'SDA' && e > falls[0] && e < falls[6] + 14.5).map((e) => e[2] - falls.filter((x) => x < e[2]).at(-1));
    assert.deepEqual(after.map((x) => Math.round(100 * x) / 100), Array(5).fill(2 * (1 + sddl)), `${sddl}`);
    assert.ok(rises.every((x, k) => Math.abs(x - falls[k] - 14) < 0.01), `${sddl}`);
    assert.deepEqual(decode(t.edges), ['S', [0xa4, 1]], `${sddl}`);
    assert.deepEqual(log(t.soc), []);
  }
  assert.ok(decode(sent(7).edges).filter((x) => x === 'P' || x === 'S').length > 1, 'SDA after SCL\'s rise: stops and starts nobody asked');
});

test('#10124 a slave stretches the clock: SCL high only once it is released, the high time counted from there (29.4)', () => {
  const t = iic(), d = device(t, 0x42, { slow: 4000 });
  t.init(0);
  t.start(0, 0x84);
  t.write(0, 0x5a, 0x81);
  t.end(0);
  assert.deepEqual([decode(t.edges), d.got], [['S', [0x84, 0], [0x5a, 0], [0x81, 0], 'P'], [0x5a, 0x81]]);
  const up = t.edges.filter(([l, v]) => l === 'SCL' && v).map(([, , at]) => at);
  assert.ok(up[9] - up[8] > 4000 && up[8] - up[7] < 600);
  assert.deepEqual(log(t.soc), []);
  // a line held low, then let go with no pull-up
  const u = iic();
  u.init(0); u.start(0, 0x84); u.pull('SCL', 0); u.run(20000);
  assert.deepEqual([u.line.SCL, log(u.soc)], [0, []]);
  u.soc.setInput('P400', null); u.run(5000);
  assert.deepEqual(log(u.soc), ['IIC0: its SCL (P400) has no pull-up: released, it does not rise']);
});

/** IIC1 as a slave at 0x42, polled: what it gets, what it sends. */
function slave(t, { data = [], regs = {} } = {}) {
  t.init(1, { SARL0: 0x84, ...regs });
  const s = { got: [], flags: [], n: 0 }, run = t.run;
  t.run = (c) => {
    run(c);
    const f = t.get(1, 'SR2');
    if (t.get(1, 'SR1') && s.flags.at(-1) !== t.get(1, 'SR1')) s.flags.push(t.get(1, 'SR1'));
    if (f & RDRF) s.got.push(t.get(1, 'DRR'));
    else if (t.get(1, 'CR2') === (BBSY | 0x20)) { if (f & (NACKF | TEND) && s.n >= data.length) t.get(1, 'DRR'); else if (f & TDRE && !(f & NACKF)) t.set(1, { DRT: data[s.n++] ?? 0xee }); }
    if (f & STOP) t.clear(1, STOP | NACKF);
  };
  return s;
}

test('#10124 IIC0 and IIC1 on one bus: a slave receives (its address first, as a dummy) and sends (29.3.5: SCL released by ICDRR\'s dummy read), its own address alone', () => {
  const t = iic(), s = slave(t, { data: [0xc3, 0x3c] });
  t.init(0);
  t.start(0, 0x84);
  t.write(0, 0x12, 0xfe);
  t.end(0);
  assert.deepEqual([s.got, s.flags], [[0x84, 0x12, 0xfe], [1]]);
  t.start(0, 0x86);
  t.until(0, NACKF);
  t.end(0);
  assert.equal(s.got.length, 3);
  t.start(0, 0x85);
  t.until(0, RDRF);
  t.set(0, { MR3: 0x40 });
  t.get(0, 'DRR');
  t.until(0, RDRF);
  t.or(0, 'MR3', 0x10); t.or(0, 'MR3', 8);
  assert.equal(t.get(0, 'DRR'), 0xc3);
  t.until(0, RDRF);
  t.or(0, 'CR2', SP);
  assert.equal(t.get(0, 'DRR'), 0x3c);
  t.until(0, STOP);
  t.run(3000);
  assert.deepEqual([t.get(1, 'CR2'), t.get(1, 'SR1')], [0, 0]);
  assert.deepEqual(decode(t.edges), ['S', [0x84, 0], [0x12, 0], [0xfe, 0], 'P', 'S', [0x86, 1], 'P', 'S', [0x85, 0], [0xc3, 0], [0x3c, 1], 'P']);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 a slave not read holds SCL low before the 9th clock of the next byte (figure 29.40); RDRFS: before the 9th until ACKBT is written, the acknowledge chosen', () => {
  const t = iic();
  t.init(0); t.init(1, { SARL0: 0x84 });
  t.start(0, 0x84);
  t.set(0, { DRT: 0x77 });
  t.run(20000);
  const ups = () => t.edges.filter(([l, v]) => l === 'SCL' && v).length;
  assert.deepEqual([ups(), t.line.SCL, t.get(1, 'SR2')], [17, 0, START | RDRF], 'the address not read: eight bits of the byte in');
  assert.equal(t.get(1, 'DRR'), 0x84);
  t.run(3000);
  assert.equal(ups(), 18);
  assert.equal(t.get(1, 'DRR'), 0x77);
  t.set(1, { MR3: 0x20 });
  t.set(0, { DRT: 0x88 });
  t.run(20000);
  assert.deepEqual([ups(), t.line.SCL, t.get(1, 'SR2') & RDRF], [26, 0, RDRF]);
  assert.equal(t.get(1, 'DRR'), 0x88);
  t.run(3000);
  assert.equal(ups(), 26, 'not released by the read');
  t.or(1, 'MR3', 0x10); t.or(1, 'MR3', 8);
  t.until(0, NACKF);
  t.end(0);
  assert.deepEqual(decode(t.edges), ['S', [0x84, 0], [0x77, 0], [0x88, 1], 'P']);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 a slave\'s addresses (29.7): 10 bits, written then read after a restart; the general call; the device ID; SMBus\'s host; each its flag', () => {
  const t = iic(), s = slave(t, { data: [0x99], regs: { SARL0: 0x35, SARU0: 5, SARL1: 0x60, SER: 0xab, MR3: 0x80 } });   // (0x235, 0x30)
  t.init(0);
  const read = () => { t.until(0, RDRF); t.set(0, { MR3: 0x50 }); t.set(0, { MR3: 0x58 }); t.get(0, 'DRR'); t.until(0, RDRF); t.or(0, 'CR2', SP); const v = t.get(0, 'DRR'); t.until(0, STOP); t.clear(0, STOP); t.set(0, { MR3: 0 }); t.run(1500); return v; };
  const again = (byte) => { t.clear(0, START); t.or(0, 'CR2', RS); t.until(0, START); t.set(0, { DRT: byte }); };
  t.start(0, 0xf4);
  t.write(0, 0x35, 0x01);
  again(0xf5);
  assert.equal(read(), 0x99);
  assert.deepEqual([s.got, s.flags], [[0x35, 0x01], [1]]);
  s.got.length = s.flags.length = 0;
  t.start(0, 0xf4); t.write(0, 0x36); t.end(0);
  t.start(0, 0x00); t.write(0, 0x06); t.end(0);
  t.start(0, 0x10); t.write(0, 0x21); t.end(0);
  assert.deepEqual([s.got, s.flags], [[0, 6, 0x10, 0x21], [8, 0x80]]);
  s.got.length = s.flags.length = 0; s.n = 0;
  t.start(0, 0xf8); t.write(0, 0x60);
  again(0xf9);
  assert.equal(read(), 0x99);
  assert.deepEqual([s.got, s.flags], [[0x60], [0x20, 0x22]]);
  assert.deepEqual(decode(t.edges).filter((x) => x[1] === 1), [[0x99, 1], [0x36, 1], [0x99, 1]]);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 two masters at once (29.10.1): the one whose 1 is a 0 on SDA loses, a slave if it is the one addressed; ST on a busy bus', () => {
  const t = iic();
  t.init(0, { SARL0: 0x24 }); t.init(1);
  t.set(0, { CR2: ST });
  // (the other's start asked while this one's SDA is already low: lost at once)
  t.set(1, { CR2: ST });
  assert.deepEqual([t.get(1, 'SR2') & AL, t.get(1, 'CR2')], [AL, BBSY]);
  t.set(0, { DRT: 0x84 }); t.until(0, NACKF); t.end(0);
  // both on the bus: IIC1's clock and data follow a device's that began with it
  const u = iic();
  u.init(0, { SARL0: 0x24 });
  u.set(0, { CR2: ST });
  u.set(0, { DRT: 0xa4 });
  const half = 300;
  u.pull('SDA', 0);
  const bit = (v) => { u.pull('SCL', 0); u.run(half); u.pull('SDA', v); u.run(half); u.pull('SCL', 1); while (!u.line.SCL) u.run(1); u.run(half / 2); };
  for (const b of [0, 0, 1, 0, 0, 1, 0, 0]) bit(b);
  assert.deepEqual([u.get(0, 'SR2') & AL, u.get(0, 'CR2')], [AL, BBSY]);
  bit(1);
  assert.deepEqual([u.line.SDA, u.get(0, 'SR1'), u.get(0, 'SR2') & RDRF], [0, 1, RDRF], 'addressed by the winner: acknowledged');
  assert.equal(u.get(0, 'DRR'), 0x24);
  assert.deepEqual([log(t.soc), log(u.soc)], [[], []]);
});

test('#10124 the arbitration of a NACK (NALE) and of a slave\'s byte (SALE), another device\'s 0 on their 1: AL, the lines released; neither with its bit at 0', () => {
  for (const on of [1, 0]) {
    // IIC1 a slave sending 0xff, IIC0 its master; the third device pulls SDA low during the data's 4th bit, or the NACK's
    const run = (at, fer) => {
      const t = iic(); slave(t, { data: [0xff], regs: { FER: fer[1] } });
      let falls = 0;
      t.device = { edge: (l, v) => { if (l === 'SCL' && !v) { falls++; t.pull('SDA', falls === at ? 0 : 1); } } };
      t.init(0, { FER: fer[0] });
      t.start(0, 0x85); t.until(0, RDRF);
      t.set(0, { MR3: 0x50 }); t.set(0, { MR3: 0x58 });
      const lost = [0, 0], poll = t.run;
      t.run = (c) => { poll(c); for (const n of [0, 1]) lost[n] |= t.get(n, 'SR2') & AL; };
      t.get(0, 'DRR'); t.until(0, RDRF);
      assert.deepEqual(log(t.soc), []);
      return [t.get(0, 'DRR'), ...lost];
    };
    assert.deepEqual(run(13, [0x72, 0x72 | on << 3]), [0xef, 0, on * AL]);
    assert.deepEqual(run(18, [0x72 | on << 2, 0x72]), [0xff, on * AL, 0]);
  }
});

test('#10124 the timeout (29.12.1): SCL held low 16384 IICφ in short mode, 65536 in long; not counted at the level TMOL and TMOH leave out', () => {
  for (const [mr2, counts] of [[7, 0x4000], [6, 0x10000], [5, null]]) {
    const t = iic();
    t.init(0, { FER: 0x53, MR1: 8, MR2: mr2 });
    t.set(0, { CR2: ST });
    while (t.line.SCL) t.run(1);
    const at = t.soc.ps / t.soc.psPerCycle;
    t.run(2 * (counts ?? 0x10000) - 40);
    assert.equal(t.get(0, 'SR2') & TMOF, 0);
    t.run(80);
    assert.equal(t.get(0, 'SR2') & TMOF, counts ? TMOF : 0, `${mr2} from ${at}`);
    assert.deepEqual(log(t.soc), []);
  }
});

test('#10124 the extra clock (29.12.2): one of SCL on a free bus, left high; one while a master holds the bus, left low', () => {
  const t = iic();
  t.init(0);
  t.set(0, { CR1: 0xbf });
  assert.equal(t.get(0, 'CR1') & 0x20, 0x20);
  t.run(3000);
  assert.deepEqual([t.get(0, 'CR1'), t.edges.map(([l, v]) => l + v)], [0x9f, ['SCL0', 'SCL1']]);
  t.set(0, { CR2: ST });
  t.run(3000);
  t.edges.length = 0;
  t.set(0, { CR1: 0xbf });
  t.run(3000);
  assert.deepEqual([t.edges.map(([l, v]) => l + v), t.get(0, 'CR1') & 0x20, t.line.SCL], [['SCL1', 'SCL0'], 0, 0]);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 the events (table 29.10): TXI at each empty ICDRT, TEI at the end, RXI at each byte, EEI for the start, the stop, the NACK; none while their enables are 0', () => {
  const t = iic();
  device(t, 0x42, { data: [5] });
  t.init(0);
  t.start(0, 0x84); t.write(0, 1); t.end(0);
  assert.deepEqual(t.events, []);
  t.set(0, { IER: 0xff });
  t.start(0, 0x84); t.write(0, 1);
  assert.deepEqual(t.events, ['IIC0_TXI', 'IIC0_EEI', 'IIC0_TXI', 'IIC0_TXI', 'IIC0_TEI']);
  t.events.length = 0;
  t.clear(0, START);
  t.or(0, 'CR2', SP); t.until(0, STOP);
  assert.deepEqual(t.events, ['IIC0_EEI']);
  t.clear(0, STOP); t.run(1000); t.events.length = 0;
  t.start(0, 0x85); t.until(0, RDRF);
  assert.deepEqual(t.events, ['IIC0_TXI', 'IIC0_EEI', 'IIC0_TXI', 'IIC0_RXI']);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 the resets (table 29.11): the internal one releases the bus and keeps the settings and BBSY; the IIC reset clears them', () => {
  const t = iic();
  t.init(0, { SARL0: 0x84 });
  t.set(0, { CR2: ST }); t.run(3000);
  assert.deepEqual(t.line, { SCL: 0, SDA: 0 });
  t.set(0, { CR1: 0xdf });
  assert.deepEqual([t.line, t.get(0, 'CR2'), t.get(0, 'SR2'), t.get(0, 'SARL0')], [{ SCL: 1, SDA: 1 }, BBSY, 0, 0x84]);
  t.set(0, { CR1: 0x1f }); t.set(0, { CR1: 0x5f });
  assert.deepEqual([t.get(0, 'CR2'), t.get(0, 'SARL0'), t.get(0, 'BRH'), t.get(0, 'CR1')], [0, 0, 0xff, 0x5f]);
  assert.deepEqual(log(t.soc), []);
});

test('#10124 what is lost or prohibited, each said once', () => {
  const said = (f, o) => { const t = iic(o); f(t); t.run(5000); return log(t.soc); };
  assert.deepEqual(said((t) => { for (let k = 0; k < 2; k++) t.set(0, { CR2: ST }); }), ['IIC0: a condition asked (ICCR2) while it is off (ICCR1\'s ICE is 0) or in reset (IICRST): it is not sent']);
  assert.deepEqual(said((t) => { t.init(0); t.start(0, 0x84); }, { pull: 0 }), ['IIC0: its SCL (P400) has no pull-up: released, it does not rise']);
  assert.deepEqual(said((t) => { t.init(0); t.set(0, { DRT: 1 }); }), ["IIC0: ICDRT written in receive mode (ICCR2's TRS is 0): it is not sent"]);
  assert.deepEqual(said((t) => { t.init(0); t.start(0, 0x84); t.set(0, { DRT: 1 }); t.set(0, { DRT: 2 }); }), ["IIC0: ICDRT written while it is full (ICSR2's TDRE is 0): the byte that waited in it is lost"]);
  assert.deepEqual(said((t) => { device(t, 0x42); t.init(0); t.start(0, 0x84); t.until(0, TEND); t.or(0, 'CR2', RS); t.set(0, { DRT: 1 }); }), ["IIC0: ICDRT written while a restart condition is asked (ICCR2's RS is 1): the byte is lost"]);
  assert.deepEqual(said((t) => { t.init(0); t.start(0, 0x84); t.until(0, NACKF); t.or(0, 'CR2', SP); t.until(0, STOP); t.run(1000); t.start(0, 0x84); }), ["IIC0: ICDRT written while ICSR2's NACKF is still 1: nothing is sent until it is cleared"]);
  assert.deepEqual(said((t) => { t.init(0, { BRL: 0xe2, MR3: 2 }); t.start(0, 0x84); }), ["IIC0: ICBRL's 2 with 3 noise filter stages (ICMR3's NF): it is to be at least 4"]);
  assert.deepEqual(said((t) => { t.init(0); t.set(0, { MR1: 0x25 }); }), ["IIC0: ICMR1's BC written (its BCWP is 0): the bit counter is not modelled as written"]);
  assert.deepEqual(said((t) => t.set(0, { CR1: 0x80 })), ['IIC0: ICCR1 written with its SOWP, SCLO and SDAO at 0: it holds SCL and SDA low']);
  assert.deepEqual(said((t) => t.soc.bus.write(0x40053016, 1, 0x80)), ["IIC0: the wakeup (ICWUR's WUE) is not modelled"]);
  assert.deepEqual(said((t) => { t.soc.bus.write(0x40040900, 4, 0); t.init(0); t.set(0, { CR2: ST }); }), ['IIC0: a start condition asked with no pin given to its SCL (PmnPFS): it is not sent']);
});
