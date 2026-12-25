// The dsPIC33EP512MU810's buses (#5506, packages/silinx-pic24/src/dspic/spi.js, pmp.js, and i2c.js with mu810.js's table): SPI1 to SPI4, I2C1 and
// I2C2, the parallel port, as masters: their registers, pins, times, interrupts, and what is not emulated said. The figures are DS70616G's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMu810 } from '../packages/silinx-pic24/src/dspic/index.js';

const US = 1e6;
// at 16 MHz, the watchdog off, NOPs; fpor: its configuration word (erased)
function chip({ fpor = 0xff } = {}) {
  const d = createMu810({ program: new Array(0x20000).fill(0), config: new Map([[0xf8000a, 0x7f], [0xf8000c, fpor]]), fcy: 16e6 });
  const w = (a, v) => d.cpu.wr(a, v, 0), r = (a) => d.cpu.rd(a, 0);
  return { ...d, w, r, wait: (us) => d.mcu.runTo(d.mcu.time + us * US), texts: () => d.cpu.log.map((l) => l.text),
    irq: (n) => (r(0x800 + 2 * (n >> 4)) >> (n & 15)) & 1, clear: (n) => w(0x800 + 2 * (n >> 4), 0) };
}
const SPI = [[0x240, 10, 9], [0x260, 33, 32], [0x2a0, 91, 90], [0x2c0, 123, 122]];

test('#5506 SPI1 to SPI4: a word and its reply, its time by both prescalers, the transfer\'s interrupt, SPIRBF until it is read', () => {
  SPI.forEach(([b, irq], i) => {
    const d = chip(), heard = [];
    d.spis[i].onTransfer((v, bits) => { heard.push([v, bits]); return 0x5a; });
    d.w(b + 2, 0x0020 | (6 << 2) | 2); d.w(b, 0x8000);        // (4:1 and 2:1: 2 MHz)
    d.w(b + 8, 0x1a7);
    d.wait(3.8); assert.deepEqual([d.irq(irq), d.r(b) & 3], [0, 0], `SPI${i + 1}`);
    d.wait(0.4); assert.deepEqual([d.irq(irq), d.r(b) & 3, heard, d.r(b + 8), d.r(b) & 3, d.texts()], [1, 1, [[0xa7, 8]], 0x5a, 0, []]);
    d.w(b + 2, 0x0420 | (7 << 2) | 1); d.w(b + 8, 0xbeef);    // (16:1 and 1:1, 16 bits)
    d.wait(17); assert.deepEqual(heard.at(-1), [0xbeef, 16]);
  });
  const d = chip(), rate = (spre, ppre) => { d.w(0x242, 0x20 | (spre << 2) | ppre); return 16e6 / d.spis[0].sck; };
  assert.deepEqual([rate(0, 0), rate(7, 0), rate(0, 1), rate(5, 2), rate(6, 3)], [512, 64, 128, 12, 2]);
});

test('#5506 the SPI\'s transmit buffer: a second word waits (SPITBF), a third is lost and said; a word not read: SPIROV, the error\'s interrupt, the first kept', () => {
  const d = chip(), heard = [];
  d.spis[0].onTransfer((v) => { heard.push(v); return v ^ 0xff; });
  d.w(0x242, 0x20 | (6 << 2) | 2); d.w(0x240, 0x8000);
  d.w(0x248, 1); d.w(0x248, 2); assert.equal(d.r(0x240) & 2, 2);
  d.w(0x248, 3);
  d.wait(4.3); assert.deepEqual([d.r(0x240) & 3, d.irq(9)], [1, 0]);
  d.wait(4.3); assert.deepEqual([heard, d.r(0x240) & 0x43, d.irq(9), d.r(0x248)], [[1, 2], 0x41, 1, 0xfe]);
  d.w(0x800, 0); d.w(0x248, 4); d.wait(4.3);
  assert.deepEqual([d.r(0x240) & 0x41, d.irq(9), d.irq(10)], [0x40, 0, 1], 'none received until SPIROV is cleared');
  d.w(0x240, 0x8000); assert.equal(d.r(0x240) & 0x40, 0);
  d.w(0x248, 5); d.wait(4.3); assert.equal(d.r(0x248), 0xfa);
  d.w(0x240, 0x8040); assert.equal(d.r(0x240) & 0x40, 0, 'never set by the program');
  assert.deepEqual(d.texts(), ['SPI1: SPIxBUF written while its transmit buffer is full (SPITBF): the word is lost']);
});

test('#5506 the SPI\'s pins: SPI2 on RG6, RG7, RG8, SPI3 where the pin select puts it, a word looped back', () => {
  const d = chip(), clocks = { RG6: 0, RD0: 0 };
  d.w(0xe6e, 0);                                              // (ANSELG)
  d.w(0x680, 0x1f20); d.w(0x6a0 + 2 * 29, 66);                // (RD0 SCK3, RD1 SDO3; SDI3 RD2)
  d.ports.onChange((p, v) => { if (v === 1 && p in clocks) clocks[p]++; });
  const loop = { RG8: 'RG7', RD1: 'RD2' };
  d.ports.onLevel((p, v) => { if (loop[p]) d.mcu.schedule(d.mcu.time, () => d.ports.setInput(loop[p], v)); });
  for (const b of [0x260, 0x2a0]) {
    d.w(b + 2, 0x0120 | (6 << 2) | 1); d.w(b, 0x8000); d.w(b + 8, 0xc5);
    d.wait(20); assert.equal(d.r(b + 8), 0xc5, b.toString(16));
  }
  assert.deepEqual([clocks, d.texts()], [{ RG6: 8, RD0: 8 }, []]);
});

test('#5506 an SPI turned off in the middle of a word leaves its pins to the port', () => {
  for (const [b, port, bit, pin] of [[0x260, 0xe60, 0x40, 'RG6'], [0x2a0, 0xe30, 1, 'RD0']]) {
    const d = chip(), at = [];
    d.w(0xe6e, 0); d.w(0x680, 0x1f20);
    d.w(port, 0xffff & ~bit); d.w(port + 4, bit);
    d.w(b + 2, 0x0120 | (6 << 2) | 1); d.w(b, 0x8000); d.w(b + 8, 0xff);
    d.wait(5); d.w(b, 0);
    d.ports.onChange((p, v) => { if (p === pin) at.push(v); });
    d.wait(40);
    assert.deepEqual([at, d.ports.level(pin), d.irq(b === 0x260 ? 33 : 91)], [[], 1, 0], pin);
  }
});

// a device of one register, at 0x50
const memory = () => { const m = { bytes: [], starts: [], stops: 0, start: (r) => m.starts.push(r), write: (b) => { m.bytes.push(b); return true; }, read: () => 0x3c, stop: () => { m.stops++; } }; return m; };
const event = (d, b, bit) => { d.w(b + 6, d.r(b + 6) | bit); d.wait(12); };

test('#5506 I2C1 on its alternate pins and I2C2: a write, a repeated start and a read, each event\'s interrupt; an address nobody has not acknowledged', () => {
  for (const [i, b, irq, fpor, scl] of [[0, 0x200, 17, 0xef, 'RD10'], [1, 0x210, 50, 0xff, 'RF5'], [1, 0x210, 50, 0xdf, 'RA2']]) {
    const d = chip({ fpor }), m = memory();
    let clocks = 0;
    d.ports.onLevel((p, v) => { if (p === scl && v === 0) clocks++; });
    for (const p of ['RD9', 'RD10', 'RF4', 'RF5', 'RA2', 'RA3']) d.ports.setInput(p, 1);
    d.i2cs[i].attach(0x50, m);
    d.w(b + 4, 38); d.w(b + 6, 0x9000);
    event(d, b, 1); assert.deepEqual([d.r(b + 8) & 0x18, d.irq(irq)], [8, 1]);
    const send = (v) => { d.clear(irq); d.w(b + 2, v); assert.equal(d.r(b + 8) & 0x4001, 0x4001); d.wait(30); assert.equal(d.irq(irq), 1); return d.r(b + 8) >> 15; };
    assert.deepEqual([send(0xa0), send(0x12)], [0, 0]);
    event(d, b, 2); assert.equal(send(0xa1), 0);
    d.w(b + 6, 0x9008); d.wait(30);
    assert.deepEqual([d.r(b + 8) & 2, d.r(b), d.r(b + 8) & 2], [2, 0x3c, 0]);
    d.w(b + 6, 0x9030); d.wait(12); event(d, b, 4);
    assert.deepEqual([m.starts, m.bytes, m.stops, d.r(b + 8) & 0x18], [[false, true], [0x12], 2, 0x10]);
    event(d, b, 1); assert.equal(send(0x40), 1);
    assert.ok(clocks > 36, `${scl}: ${clocks}`);
    assert.deepEqual(d.texts(), []);
  }
});

test('#5506 I2C1 with an erased FPOR: its standard pins are not in the package: said, nothing answers', () => {
  const d = chip(), m = memory();
  d.i2cs[0].attach(0x50, m);
  d.w(0x204, 38); d.w(0x206, 0x9000); event(d, 0x200, 1); d.w(0x202, 0xa0); d.wait(30);
  assert.deepEqual([d.r(0x208) >> 15, m.starts, d.texts()], [1, [], ['I2C1\'s SDA and SCL are on no pin of this package (FPOR\'s ALTI2C1, 0 for the alternate ones): nothing answers']]);
});

test('#5506 the parallel port: writes and reads on PMDIN1, the read before\'s given first, the address moved, BUSY and the interrupt; its chip selects', () => {
  const d = chip(), cells = new Map([[2, 0x77], [3, 0x88]]), other = [];
  d.pmp.attach('any', { write: (a, v) => cells.set(a, v), read: (a) => cells.get(a) ?? 0 });
  d.pmp.attach(1, { write: (a, v) => other.push([a, v]), read: () => 0 });
  d.w(0x60c, 0x0003); d.w(0x602, 0x2a00 | (15 << 2)); d.w(0x600, 0x8300);   // (master mode 2, IRQM 01, INCM 01, WAITM 15)
  d.w(0x608, 0x41);
  assert.deepEqual([d.r(0x602) >> 15, d.irq(45)], [1, 0]);
  d.wait(2); assert.deepEqual([d.r(0x602) >> 15, d.irq(45), cells.get(0), d.r(0x604)], [0, 1, 0x41, 1]);
  d.w(0x602, 0x2200 | (15 << 2)); d.w(0x608, 0x42); d.w(0x604, 9); d.wait(2); assert.equal(d.r(0x604), 9, 'an address written during a cycle stays');
  d.w(0x602, 0x2a00 | (15 << 2)); d.w(0x604, 2);
  const got = [0, 1, 2].map(() => { const v = d.r(0x608); d.wait(2); return v; });
  assert.deepEqual([got.slice(1), d.r(0x604)], [[0x77, 0x88], 5]);
  assert.deepEqual(other, []);
  d.w(0x600, 0x8380); d.w(0x604, 0x4001); d.w(0x608, 0x55); d.wait(2);
  assert.deepEqual(other, [[1, 0x55]]);
  d.w(0x600, 0x8180); d.w(0x604, 0x4001); d.w(0x608, 0x66); d.wait(2);
  assert.equal(other.length, 1, 'no PTWREN');
  assert.deepEqual(d.texts(), []);
});

test('#5506 the parallel port in 16 bits: two bytes, the low one first', () => {
  const d = chip(), sent = [];
  d.pmp.attach(2, { write: (a, v) => sent.push(v), read: () => 0x12 });
  d.w(0x602, 0x0600 | (1 << 2)); d.w(0x600, 0x8340); d.w(0x604, 0x8000);
  d.w(0x608, 0xbeef); d.wait(3); d.r(0x608); d.wait(3);
  assert.deepEqual([sent, d.r(0x608)], [[0xef, 0xbe], 0x1212]);
});

test('#5506 the buses\' limits, each said', () => {
  const d = chip();
  d.w(0x240, 0x8000); d.w(0x2a4, 0x8001); d.w(0x21a, 0x20);
  d.w(0x600, 0x8000); d.w(0x602, 0x0200 | (15 << 2)); d.w(0x600, 0x8b00); d.w(0x608, 1); d.w(0x608, 2);
  assert.deepEqual(d.texts(), ['SPI1: the slave mode (SPIxCON1\'s MSTEN 0) is not emulated: it shifts nothing', 'SPI3: the framed modes (SPIxCON2\'s FRMEN) are not emulated: no frame pulse',
    'SPI3: the enhanced buffer (SPIxCON2\'s SPIBEN) is not emulated: one word deep', 'I2C2: the slave mode (its address in I2CxADD) is not emulated: it answers no master',
    'the parallel port\'s slave modes (PMMODE\'s MODE 0x) are not emulated: it answers no master', 'the parallel port\'s multiplexed addresses (PMCON\'s ADRMUX) are not emulated: taken as on pins of their own',
    'PMDIN1 used while the parallel port is busy (PMMODE\'s BUSY): no cycle']);
});
