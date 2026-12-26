// The RA4M1's SPIs in the Cortex-M emulator (#10124; packages/silinx-cortexm/src/ra4m1-spi.js) against the figures of its hardware
// manual (R01UH0887, section 31): the registers after a reset, the bit rates (table 31.3), a frame's delays (tables 31.8 to
// 31.10) and edges in the four modes (figures 31.22, 31.23), the lengths, the two orders, the parity, the loopbacks (table 31.11),
// the buffers' flags and events (31.3.7), the errors (table 31.7), the auto-stop, a slave, a multi-master; what is lost or
// prohibited, said once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRa4m1 } from '../packages/silinx-cortexm/src/index.js';
import { EVENTS, PSEL } from '../packages/silinx-cortexm/src/ra4m1-maps.js';
import { runRa } from './ra4m1-lib.mjs';

const O = { CR: [0, 1], SSLP: [1, 1], PCR: [2, 1], SR: [3, 1], DR: [4, 2], DW: [4, 4], DB: [4, 1], BR: [10, 1], DCR: [11, 1], CKD: [12, 1], SSLND: [13, 1], ND: [14, 1], CR2: [15, 1], CMD: [16, 2] };
const M = 0x48, S = 0x40;   // (SPCR: SPE and MSTR; SPE)
const PINS = [{ RSPCK: 'P102', MOSI: 'P101', MISO: 'P100', SSL0: 'P103' }, { RSPCK: 'P111', MOSI: 'P109', MISO: 'P110', SSL0: 'P112' }];
const log = (soc) => soc.cpu.log.map((l) => l.message);

/** The part at `b .` on HOCO, 48 MHz (ICLK and PCLKA by `div`), its SPIs on, their pins given; `join`: SPI0's to SPI1's. */
function spi({ div = 0x10010100, join = false } = {}) {
  const soc = createRa4m1(), words = new Uint32Array([0x20008000, 9, 0xe7fee7fe]);
  soc.load({ segments: [{ address: 0x404, bytes: Uint8Array.of(0xff, 0xce, 0xff, 0xff) }, { address: 0, bytes: new Uint8Array(words.buffer) }] });
  const w = (a, size, v) => soc.bus.write(a, size, v);
  w(0x4001e3fe, 2, 0xa503); w(0x4001e0a0, 1, 0); w(0x4001e031, 1, 1); w(0x4001e020, 4, div); w(0x4001e026, 1, 0);
  w(0x40047000, 4, 0xfff3ffff);
  w(0x40040d03, 1, 0); w(0x40040d03, 1, 0x40);
  const pfs = (pin, v) => w(0x40040800 + 0x40 * Number(pin[1]) + 4 * Number(pin.slice(2)), 4, v);
  for (const p of PINS) for (const pin of Object.values(p)) { pfs(pin, 0); pfs(pin, 0x06010000); }
  const t = { soc, pfs, events: [], edges: [] };
  t.set = (n, regs) => { for (const [r, v] of Object.entries(regs)) w(0x40072000 + 0x100 * n + O[r][0], O[r][1], v); };
  t.get = (n, r) => soc.bus.read(0x40072000 + 0x100 * n + O[r][0], O[r][1]);
  t.run = (cycles) => soc.runTo(soc.ps + cycles * soc.psPerCycle);
  const event = soc.icu.event.bind(soc.icu);
  soc.icu.event = (e, keep) => { t.events.push(Object.keys(EVENTS).find((k) => EVENTS[k] === e)); event(e, keep); };
  soc.onChange((pin, v, at) => {
    for (const [n, p] of PINS.entries()) for (const [s, q] of Object.entries(p)) if (q === pin) {
      t.edges.push([`${s}${n}`, v, Math.round(at / soc.psPerCycle)]);
      if (join) soc.setInput(PINS[1 - n][s], v);
    }
  });
  /** A signal's changes from now on, their cycles counted from the first: [[level, cycle]…]. */
  t.changes = (signal, from) => t.edges.filter(([s]) => s === signal).map(([, v, at]) => [v, at - from]);
  /** A frame of SPI0's, whole: the cycle its select is asserted. */
  t.send = (v, r = 'DR') => { t.edges = []; t.events = []; t.set(0, { [r]: v }); t.run(1e5); return t.edges.find(([s]) => s === 'SSL00')?.[2]; };
  return t;
}
/** MOSI's level at each of RSPCK's edges to `level`. */
const sampled = (t, level) => {
  const bits = []; let mosi = 0;
  for (const [s, v] of t.edges) { if (s === 'MOSI0') mosi = v; if (s === 'RSPCK0' && v === level) bits.push(mosi); }
  return bits;
};

test('#10124 the SPIs after a reset (31.2); stopped by MSTPCRB, said; their pins (table 19\'s PSEL 6)', () => {
  const t = spi();
  assert.deepEqual(['CR', 'SSLP', 'PCR', 'SR', 'BR', 'DCR', 'CKD', 'SSLND', 'ND', 'CR2', 'CMD'].map((r) => t.get(0, r)), [0, 0, 0, 0x20, 0xff, 0, 0, 0, 0, 0, 0x070d]);
  t.set(1, { SSLP: 0xff, PCR: 0xff, DCR: 0xff, CKD: 0xff, SSLND: 0xff, ND: 0xff, CR2: 0xff, CMD: 0xffff });
  assert.deepEqual(['SSLP', 'PCR', 'DCR', 'CKD', 'SSLND', 'ND', 'CR2', 'CMD'].map((r) => t.get(1, r)), [0xf, 0x33, 0x70, 7, 7, 7, 0x1f, 0xff7f]);
  assert.deepEqual(log(t.soc), []);
  t.soc.bus.write(0x40047000, 4, 0xffffffff);
  assert.equal(t.get(0, 'SR'), 0);
  assert.deepEqual(log(t.soc), ['SPI0 read while its module is stopped (MSTPCRB\'s bit 19 is 1): it reads 0']);
  const of = (k) => Object.entries(PSEL).filter(([, f]) => f[6]?.[0] === k).map(([p, f]) => `${p} ${f[6][1]}`).sort();
  assert.deepEqual(of('SPI0'), ['P100 MISO', 'P101 MOSI', 'P102 RSPCK', 'P103 SSL0', 'P104 SSL1', 'P105 SSL2', 'P106 SSL3', 'P410 MISO', 'P411 MOSI']);
  assert.deepEqual(of('SPI1'), ['P108 SSL0', 'P109 MOSI', 'P110 MISO', 'P111 RSPCK', 'P112 SSL0', 'P204 RSPCK', 'P205 SSL0', 'P206 SSL1', 'P300 SSL1', 'P301 SSL2', 'P302 SSL3', 'P407 SSL3']);
});

test('#10124 the bit rate: table 31.3\'s divisions of PCLKA, which may be slower than the core', () => {
  for (const [n, N, ratio] of [[0, 0, 2], [1, 0, 4], [2, 0, 6], [5, 0, 12], [5, 1, 24], [5, 2, 48], [5, 3, 96], [255, 3, 4096]]) for (const [div, k] of [[0x10010100, 1], [0x10011100, 2]]) {
    const t = spi({ div });
    t.set(0, { BR: n, CMD: 0x0700 | N << 2, CR: M });
    t.send(0);
    const up = t.changes('RSPCK0', 0).filter(([v]) => v === 1).map(([, at]) => at);
    assert.equal(up.length, 8);
    assert.deepEqual([up[1] - up[0], up[7] - up[0]], [ratio * k, 7 * ratio * k], `SPBR ${n}, BRDV ${N}`);
    assert.deepEqual(log(t.soc), []);
  }
});

test('#10124 a master\'s frame: the delays of tables 31.8 to 31.10, one frame after another', () => {
  const run = (regs) => {
    const t = spi();
    t.set(0, { BR: 1, CMD: 0x0700, ...regs, CR: M });   // (RSPCK 4 cycles)
    t.edges = [];
    t.set(0, { DR: 0x55 }); t.set(0, { DR: 0xaa });
    t.run(2000);
    const at = t.edges.find(([s]) => s === 'SSL00')[2], clock = t.changes('RSPCK0', at);
    return [t.changes('SSL00', at), clock.length, clock[0], clock[15], clock[16]];
  };
  // t1 1 RSPCK, 15 halves to the last edge, t2 1 RSPCK, t3 1 RSPCK and 2 PCLKA
  assert.deepEqual(run({}), [[[0, 0], [1, 38], [0, 44], [1, 82]], 32, [1, 4], [0, 34], [1, 48]]);
  // (the registers alone do nothing: their enable bits)
  assert.deepEqual(run({ CKD: 7, SSLND: 7, ND: 7 }), run({}));
  assert.deepEqual(run({ CKD: 2, SSLND: 4, ND: 7, CMD: 0xe700 }), [[[0, 0], [1, 62], [0, 96], [1, 158]], 32, [1, 12], [0, 42], [1, 108]]);
});

test('#10124 the four modes: the clock at rest, the edge that samples and the one that changes the data (figures 31.22, 31.23)', () => {
  for (const mode of [0, 1, 2, 3]) {
    const t = spi(), cpol = mode >> 1, cpha = mode & 1;
    t.set(0, { BR: 1, CMD: 0x0700 | cpol << 1 | cpha, CR: M });
    assert.equal(t.soc.pinLevel('P102'), cpol, 'at rest');
    const at = t.send(0xb2), clock = t.changes('RSPCK0', at);
    assert.deepEqual(clock.map(([v]) => v), Array.from({ length: 16 }, (_, k) => (k & 1 ? cpol : 1 - cpol)));
    assert.deepEqual(sampled(t, cpha ? cpol : 1 - cpol), [1, 0, 1, 1, 0, 0, 1, 0], `mode ${mode}`);
    // CPHA 0: the first bit at the select, the others at the trailing edges; CPHA 1: each at a leading edge
    const first = t.changes('MOSI0', at)[0];
    assert.deepEqual(first, [1, cpha ? 4 : 0]);
    assert.ok(t.changes('MOSI0', at).slice(1).every(([, c]) => clock.some(([v, e]) => e === c && v === (cpha ? 1 - cpol : cpol))));
    assert.deepEqual(log(t.soc), []);
  }
});

test('#10124 the lengths, 8 to 32 bits, the most or the least significant first; the access SPDCR says, else said', () => {
  const back = (cmd, dcr, r, v) => { const t = spi(); t.set(0, { BR: 0, CMD: cmd, DCR: dcr, PCR: 2, CR: M }); t.send(v, r); return [t.changes('RSPCK0', 0).length / 2, t.get(0, r), sampled(t, 1), log(t.soc)]; };
  for (const [spb, n] of [[4, 8], [7, 8], [8, 9], [11, 12], [15, 16]]) {
    const [clocks, got, bits, said] = back(spb << 8, 0, 'DR', 0xa5c3);
    assert.deepEqual([clocks, got, bits.join(''), said], [n, 0xa5c3, (0xa5c3 & (2 ** n - 1)).toString(2).padStart(n, '0'), []]);   // (the bits not sent kept: 31.2.5)
  }
  for (const [spb, n] of [[0, 20], [1, 24], [2, 32], [3, 32]]) assert.deepEqual(back(spb << 8, 0x20, 'DW', 0x812345c3).slice(0, 2), [n, 0x812345c3]);
  assert.equal(back(0x1700, 0, 'DR', 0xb2)[2].join(''), '01001101');
  assert.deepEqual(back(0x0700, 0x40, 'DB', 0xb2), [8, 0xb2, [1, 0, 1, 1, 0, 0, 1, 0], []]);
  assert.deepEqual(back(0x0700, 0, 'DB', 0xb2)[3], ['SPI0: SPDR accessed by 8 bits where SPDCR (SPBYT, SPLW) says 16: prohibited']);
  assert.deepEqual(back(0x0100, 0, 'DR', 1)[3], ['SPI0: 24 bits (SPCMD0\'s SPB) with SPDR accessed by 16 (SPDCR): prohibited']);
  assert.deepEqual(back(0x0f00, 0x40, 'DB', 1)[3], ['SPI0: 16 bits (SPCMD0\'s SPB) with SPDR accessed by 8 (SPDCR): prohibited']);
});

test('#10124 the selects: SSLA\'s, its polarity, none by SSLA 4; MOSI between frames (table 31.6); without selects (SPMS)', () => {
  const t = spi();
  t.pfs('P104', 0); t.pfs('P104', 0x06010000);
  t.set(0, { BR: 0, CMD: 0x0710, SSLP: 2, CR: 8 });
  assert.deepEqual([t.soc.pinLevel('P103'), t.soc.pinLevel('P104')], [1, 0]);   // (a master's pins driven with SPE 0 too: table 31.5)
  t.set(0, { CR: M });
  const ssl1 = [];
  t.soc.onChange((p, v) => { if (p === 'P104') ssl1.push(v); });
  assert.equal(t.send(1), undefined, 'SSL0 not asserted');
  assert.deepEqual([ssl1, t.soc.pinLevel('P101')], [[1, 0], 1]);
  t.set(0, { CR: 8, PCR: 0x20 }); assert.equal(t.soc.pinLevel('P101'), 0);
  t.set(0, { PCR: 0x30 }); assert.equal(t.soc.pinLevel('P101'), 1);
  t.set(0, { PCR: 0, CMD: 0x0740, CR: M });
  t.send(1);
  assert.deepEqual([ssl1, log(t.soc)], [[1, 0], ['SPI0: SPCMD0\'s SSLA 4: prohibited, no slave is selected']]);
  const c = spi();
  c.set(0, { BR: 0, CMD: 0x0700, CR: M | 1 });
  assert.equal(c.soc.pinLevel('P103'), null);
  assert.equal(c.send(0x80), undefined);
  assert.deepEqual([sampled(c, 1), log(c.soc)], [[1, 0, 0, 0, 0, 0, 0, 0], []]);
});

test('#10124 the loopbacks (table 31.11), the parity (31.3.4 (2)) and its self-diagnosis (figure 31.43)', () => {
  const run = (pcr, cr2, v, cmd = 0x0700) => { const t = spi(); t.set(0, { BR: 0, CMD: cmd, PCR: pcr, CR2: cr2, CR: M }); t.send(v); return [t.get(0, 'DR'), t.get(0, 'SR') & 8]; };
  assert.deepEqual([run(1, 0, 0xb2), run(2, 0, 0xb2), run(3, 0, 0xb2), run(0, 0, 0xb2)], [[0x4d, 0], [0xb2, 0], [0xb2, 0], [0, 0]]);
  // even, odd; the last bit sent replaced
  assert.deepEqual([run(2, 1, 0xb2), run(2, 1, 0xb0), run(2, 3, 0xb2), run(2, 1, 0x32, 0x1700)], [[0xb2, 0], [0xb1, 0], [0xb3, 0], [0xb2, 0]]);
  // the parity the program's (PTE): right, then wrong; and an inverted frame of 8 bits, its parity still even; of 9, wrong
  assert.deepEqual([run(2, 9, 0xb3)[1], run(2, 9, 0xb2)[1], run(2, 9, 0xb2)[0], run(1, 1, 0xb2)[1], run(1, 1, 0xb2, 0x0800)[1]], [8, 0, 0xb2, 0, 8]);
});

test('#10124 the buffers\' flags and events (31.3.7, 31.4): one frame waiting, SPRF by the last sampling, the idle ones after t3', () => {
  const t = spi();
  t.set(0, { BR: 1, CMD: 0x0700, PCR: 2, CR2: 4, CR: M | 0xa0 });
  assert.deepEqual(t.events, ['SPI0_SPTI']);   // (SPE set with SPTIE)
  t.events = [];
  t.set(0, { DR: 0x11 });
  assert.deepEqual([t.get(0, 'SR'), t.events], [0x22, ['SPI0_SPTI']]);   // (taken at once: SPTEF, IDLNF)
  t.set(0, { DR: 0x22 });
  assert.equal(t.get(0, 'SR'), 0x02);
  t.set(0, { DR: 0x33 });
  assert.deepEqual(log(t.soc), ['SPI0: SPDR written while its transmit buffer is full (SPSR\'s SPTEF is 0): the frame is lost']);
  t.run(25); assert.equal(t.get(0, 'SR'), 0x02);
  t.run(9); assert.equal(t.get(0, 'SR'), 0xa2);   // (cycle 32: the eighth sampling, the waiting frame taken)
  assert.deepEqual(t.events, ['SPI0_SPTI', 'SPI0_SPRI', 'SPI0_SPTI']);
  assert.deepEqual([t.get(0, 'DR'), t.get(0, 'SR'), t.get(0, 'DR')], [0x11, 0x22, 0x11]);
  t.set(0, { DCR: 0x10 }); assert.equal(t.get(0, 'DR'), 0x22); t.set(0, { DCR: 0 });   // (SPRDTD: the last written)
  t.run(200);
  assert.deepEqual([t.get(0, 'SR'), t.get(0, 'DR'), t.events.slice(3)], [0xa0, 0x22, ['SPI0_SPRI', 'SPI0_SPII', 'SPI0_SPTEND']]);
  // transmit only: nothing received
  t.set(0, { CR: 0 }); t.set(0, { CR: M | 2 }); t.send(0x44);
  assert.deepEqual([t.get(0, 'SR'), t.get(0, 'DR'), t.events], [0x20, 0x22, ['SPI0_SPII', 'SPI0_SPTEND']]);
});

test('#10124 an overrun (figure 31.28): the first frame kept, the flag cleared by 0 after it is read, its event held; the auto-stop (figure 31.30)', () => {
  const t = spi();
  t.set(0, { BR: 0, CMD: 0x0700, PCR: 2, CR: M | 0x10 });
  t.send(0x11); t.send(0x22);
  assert.deepEqual(t.events.filter((e) => e !== 'SPI0_SPTEND'), ['SPI0_SPEI']);
  t.set(0, { SR: 0 });                             // (not read at 1 yet: it stays)
  assert.equal(t.get(0, 'SR'), 0xa1);
  assert.equal(t.get(0, 'DR'), 0x11);
  t.send(0x33);
  assert.deepEqual([t.get(0, 'SR'), t.get(0, 'DR')], [0x21, 0x11]);   // (no reception until OVRF is cleared)
  t.set(0, { SR: 0 }); t.send(0x44);
  assert.deepEqual([t.get(0, 'SR'), t.get(0, 'DR')], [0xa0, 0x44]);
  for (const cpha of [0, 1]) {
    const s = spi();
    s.set(0, { BR: 0, CMD: 0x0700 | cpha, PCR: 2, CR2: 0x10, CR: M });
    s.send(0x11); s.send(0x22);
    assert.deepEqual([s.changes('RSPCK0', 0).length, s.soc.pinLevel('P102'), s.soc.pinLevel('P103'), s.get(0, 'SR')], [14 + cpha, cpha, 0, 0xa2]);
    assert.equal(s.get(0, 'DR'), 0x11);
    s.run(100);
    assert.deepEqual([s.changes('RSPCK0', 0).length, s.get(0, 'SR'), s.get(0, 'DR'), log(s.soc)], [16, 0xa0, 0x22, []]);
  }
});

test('#10124 SPI0 the master of SPI1, a slave: a frame each way in the four modes, 32 bits, the slave\'s MISO its own only while selected', () => {
  for (const mode of [0, 1, 2, 3]) {
    const t = spi({ join: true });
    t.set(1, { CMD: 0x0700 | mode, CR: S }); t.set(0, { BR: 3, CMD: 0x0700 | mode, CR: M });
    assert.equal(t.soc.pin('P110').driven, null);
    for (const [a, b] of [[0xb2, 0x4e], [0x01, 0x80]]) {
      t.set(1, { DR: b }); t.send(a);
      assert.deepEqual([t.get(1, 'DR'), t.get(0, 'DR'), t.get(0, 'SR'), t.get(1, 'SR'), t.soc.pin('P110').driven], [a, b, 0x20, 0x22, null], `mode ${mode}`);
      assert.deepEqual(t.events.filter((e) => e.startsWith('SPI1')), ['SPI1_SPTEND']);
    }
    assert.deepEqual(log(t.soc), []);
  }
  const t = spi({ join: true });
  for (const [n, cr] of [[1, S | 1], [0, M | 1]]) t.set(n, { BR: 2, CMD: 0x0201, DCR: 0x20, CR: cr });   // (3 wires)
  t.set(1, { DW: 0x89abcdef }); t.send(0x12345678, 'DW');
  assert.deepEqual([t.get(1, 'DW'), t.get(0, 'DW'), t.events, log(t.soc)], [0x12345678, 0x89abcdef, ['SPI1_SPTEND', 'SPI0_SPTEND'], []]);
});

test('#10124 a slave\'s errors (table 31.7): no data ready, an underrun; its select lost, a mode fault; SPE held at 0 until MODF is cleared', () => {
  for (const cpha of [0, 1]) {
    const t = spi({ join: true });
    t.set(1, { CMD: 0x0700 | cpha, CR: S | 0x10 }); t.set(0, { BR: 1, CMD: 0x0700 | cpha, CR: M });
    t.send(0x55);
    assert.deepEqual([t.get(1, 'SR'), t.get(1, 'CR'), t.events[0]], [0x34, 0x10, 'SPI1_SPEI']);
    t.set(1, { CR: S });
    assert.equal(t.get(1, 'CR'), 0);
    t.set(1, { SR: 0 }); t.set(1, { CR: S });
    assert.deepEqual([t.get(1, 'SR'), t.get(1, 'CR')], [0x22, S]);
    assert.deepEqual(log(t.soc), ['SPI1: SPCR\'s SPE set while SPSR\'s MODF is 1: it stays 0']);
  }
  for (const modfen of [4, 0]) {
    const t = spi({ join: true });
    t.set(1, { CMD: 0x0700, CR: S | modfen }); t.set(1, { DR: 0x99 });
    t.soc.setInput('P112', 0); t.soc.setInput('P111', 1); t.soc.setInput('P111', 0);
    assert.equal(t.soc.pin('P110').driven, 0);
    t.soc.setInput('P112', 1);
    assert.deepEqual([t.get(1, 'SR'), t.get(1, 'CR'), log(t.soc)], modfen ? [0x24, 4, []] : [0x22, S, ['SPI1: SSL0 negated in the middle of a frame (SPCR\'s MODFEN is 0: no mode fault): the frame is lost']]);
  }
  const t = spi();   // (31.3.10 (2)'s note 3)
  t.set(1, { CMD: 0x0700, CR: S }); t.set(1, { DR: 1 }); t.set(1, { DR: 2 });
  t.soc.setInput('P111', 0); t.soc.setInput('P112', 0);
  for (let k = 0; k < 16; k++) { t.soc.setInput('P111', 1); t.soc.setInput('P111', 0); }
  assert.deepEqual([t.get(1, 'SR'), log(t.soc)], [0xa2, ['SPI1: a slave with CPHA 0 takes one frame at each assertion of SSL0: the clock that follows it is ignored']]);
});

test('#10124 a multi-master: its pins released while another selects it, a mode fault in a frame or before it', () => {
  const t = spi();
  t.soc.setInput('P103', 1);
  t.set(0, { BR: 3, CMD: 0x0700, CR: M | 4 });
  t.set(0, { DR: 0xff }); t.run(20);
  assert.deepEqual([t.soc.pin('P101').driven, t.soc.pin('P103').driven], [1, null]);
  t.soc.setInput('P103', 0);
  assert.deepEqual([t.soc.pin('P101').driven, t.soc.pin('P102').driven, t.get(0, 'SR'), t.get(0, 'CR')], [null, null, 0x24, 0xc]);
  t.soc.setInput('P103', 1);
  assert.equal(t.soc.pin('P102').driven, 0);
  t.set(0, { SR: 0 }); t.soc.setInput('P103', 0); t.set(0, { CR: M | 4 });
  assert.deepEqual([t.get(0, 'SR'), t.get(0, 'CR'), log(t.soc)], [0x24, 0xc, []]);
});

test('#10124 what the manual prohibits or loses, said once: a setting changed while it is on, SPDR written while it is off, a slave of 3 wires with CPHA 0', () => {
  const t = spi();
  t.set(0, { DR: 1 }); t.set(0, { DR: 1 });
  t.set(0, { CMD: 0x0700, CR: M });
  t.set(0, { BR: 1 }); t.set(0, { CMD: 0x0701 });
  t.set(1, { CMD: 0x0700, CR: S | 1 });
  t.set(1, { BR: 1, CKD: 1 });   // (a slave's: not used)
  assert.deepEqual(log(t.soc), ['SPI0: SPDR written with the SPI off (SPCR\'s SPE): the frame is lost', 'SPI0: SPBR changed while the SPI is on (SPCR\'s SPE is 1): prohibited',
    'SPI1: a slave without SSL0 (SPCR\'s SPMS) with CPHA 0: prohibited']);
  const s = spi();
  s.set(0, { CMD: 0x0700, CR: M }); s.set(0, { CR: M | 2 });
  assert.deepEqual(log(s.soc), ['SPI0: SPCR changed while the SPI is on (SPCR\'s SPE is 1): prohibited']);
  // (switched off in a frame: the frame dropped, no event of its end)
  s.set(0, { DR: 0xff }); s.run(600); s.events = []; s.set(0, { CR: 8 }); s.run(1e5);
  assert.deepEqual([s.events, s.get(0, 'SR'), s.soc.pinLevel('P103')], [[], 0x20, 1]);
});

test('#10124 a C program: sixteen bytes by the two interrupts, looped back, on the instruction engine', async () => {
  const soc = await runRa(String.raw`
#define SPI1(o) (0x40072100 + (o))
volatile uint8_t in[16]; volatile int sent, got;
void irq0(void) { IELSR(0) &= ~0x10000u; if (sent < 16) R16(SPI1(4)) = (uint16_t)(3 * sent++ + 1); else R8(SPI1(0)) &= (uint8_t)~0x20; }
void irq1(void) { IELSR(1) &= ~0x10000u; in[got++] = (uint8_t)R16(SPI1(4)); }
int main(void) {
  clock48(); MSTPCRB &= ~(1u << 18);
  R8(SPI1(2)) = 2; R8(SPI1(10)) = 5; R16(SPI1(16)) = 0x0703;
  IELSR(0) = 0xB3; IELSR(1) = 0xB2; ISER = 3;
  R8(SPI1(0)) = 0xE8;
  while (got < 16) { }
  int ok = 1; for (int k = 0; k < 16; k++) if (in[k] != (uint8_t)(3 * k + 1)) ok = 0;
  return ok && !(R8(SPI1(3)) & 0x1D) ? 1 : 2;
}`);
  soc.runTo(1e9);
  assert.equal(soc.cpu.r[0], 1);
  assert.deepEqual(log(soc), []);
});

test('#10124 what the clock steps and the pins a block has, kept while nothing changes them: the ADC and the SPIs only while their modules are on; a signal moved to another pin by PmnPFS, there at once', () => {
  const soc = createRa4m1(), w = (a, size, v) => soc.bus.write(a, size, v), stepped = () => [soc.adc, ...soc.spis].filter((p) => soc.peripherals.includes(p)).map((p) => p.name);
  soc.load({ segments: [{ address: 0, bytes: Uint8Array.of(0, 0x80, 0, 0x20, 9, 0, 0, 0, 0xfe, 0xe7, 0xfe, 0xe7) }] });
  assert.deepEqual(stepped(), []);
  const others = soc.peripherals.length;
  w(0x40047000, 4, 0xffffffff & ~(1 << 18));
  assert.deepEqual(stepped(), ['SPI1']);
  w(0x40047000, 4, 0xffffffff & ~(1 << 19));
  assert.deepEqual([stepped(), soc.peripherals.length], [['SPI0'], others + 1]);
  soc.systemReset();
  assert.deepEqual(stepped(), []);
  // SCI0's TXD on one of its pins, then on another, then on none
  const pins = Object.entries(PSEL).flatMap(([p, f]) => Object.entries(f).filter(([, [b, x]]) => b === 'SCI0' && x === 'TXD').map(([k]) => [p, Number(k) * 2 ** 24 + 0x10000]));
  const pfs = (p) => 0x40040800 + 0x40 * Number(p[1]) + 4 * Number(p.slice(2)), at = () => soc.io.pinFor('SCI0', 'TXD');
  assert.ok(pins.length > 1);
  w(0x40040d03, 1, 0); w(0x40040d03, 1, 0x40);
  assert.equal(at(), null);
  for (const [p, v] of pins) { w(pfs(p), 4, v); assert.equal(at(), p); w(pfs(p), 4, 0); assert.equal(at(), null); }
  w(pfs(pins[0][0]), 4, pins[0][1]);
  assert.equal(at(), pins[0][0]);
  soc.systemReset();
  assert.equal(at(), null);
});
