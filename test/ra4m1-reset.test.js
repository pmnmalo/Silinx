// The RA4M1's resets in the Cortex-M emulator (#10124; packages/silinx-cortexm/src/ra4m1.js, ra4m1-system.js), as its
// hardware manual gives them (R01UH0887, section 5, tables 5.2 to 5.5; 23.4.8): a program that resets itself finds its
// clocks, ports, interrupt links and UARTs as at a reset, and what a software reset keeps: RSTSR0 to RSTSR2's flags with SWRF
// set, the sub-clock's and LOCO's registers, the AGTs' and the SRAM. AIRCR's VECTRESET, the core's alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRa4m1 } from '../packages/silinx-cortexm/src/index.js';

const SYSTEM = 0x4001e000, RSTSR0 = 0x4001e410, RSTSR1 = 0x4001e0c0, RSTSR2 = 0x4001e411, MSTPCRB = 0x40047000, MSTPCRD = 0x40047008;
const AIRCR = 0xe000ed0c, AGT0 = 0x40084000, PCNTR1 = 0x40040020, IELSR0 = 0x40006300, SCR2 = 0x40070042, BRR2 = 0x40070041;

const OFS1 = { address: 0x404, bytes: Uint8Array.of(0xff, 0xce, 0xff, 0xff) };   // HOCO on, at 48 MHz

/** The part with `b .` at its reset handler, its table at `start`. */
function part(start = 0) {
  const soc = createRa4m1({ start }), words = new Uint32Array([0x20008000, start + 9, 0xe7fee7fe]);
  soc.load({ segments: [OFS1, { address: start, bytes: new Uint8Array(words.buffer) }] });
  return soc;
}

/** Its clocks, a port, a link, AGT0 on PCLKB (or as mr1 says) and SCI2 set up. */
function setUp(soc, mr1 = 0) {
  const w = (a, n, v) => soc.bus.write(a, n, v);
  w(SYSTEM + 0x3fe, 2, 0xa503);
  w(SYSTEM + 0xa0, 1, 0); w(SYSTEM + 0x31, 1, 1); w(SYSTEM + 0x20, 4, 0x10010100); w(SYSTEM + 0x26, 1, 0);
  w(SYSTEM + 0x480, 1, 0); w(SYSTEM + 0x481, 1, 1);
  w(MSTPCRD, 4, 0xfffffff7); w(MSTPCRB, 4, 0xdfffffff);
  w(PCNTR1, 4, 0x08000800);
  w(IELSR0, 4, 0x1e);
  w(BRR2, 1, 12); w(SCR2, 1, 0x20);
  w(AGT0 + 9, 1, mr1); w(AGT0, 2, 9999); w(AGT0 + 8, 1, 1);
}

const flags = (soc) => [soc.bus.read(RSTSR0, 1), soc.bus.read(RSTSR1, 2), soc.bus.read(RSTSR2, 1)];

for (const start of [0, 0x4000]) {
  test(`#10124 the RA4M1's own reset, its program at 0x${start.toString(16)}: its clocks, ports, links and UARTs as at a reset; RSTSR's flags, the sub-clock, the AGTs and the SRAM kept`, () => {
    const soc = part(start), at = (a, n = 4) => soc.bus.read(a, n);
    assert.deepEqual(flags(soc), [1, 0, 0], 'the power-on\'s: PORF');
    setUp(soc);
    soc.bus.write(RSTSR2, 1, 1);
    soc.bus.write(0x20000100, 4, 0x600d);
    soc.runTo(1e8);
    assert.equal(soc.pinLevel('P111'), 1);
    soc.bus.write(AIRCR, 4, 0x05fa0004);
    soc.runTo(2e8);
    assert.deepEqual(flags(soc), [1, 4, 1], 'PORF and CWSF kept, SWRF set');
    assert.equal(soc.system.clocks.ICLK, 500e3, 'MOCO / 16');
    assert.deepEqual([0x20, 0x26, 0x31, 0xa0, 0x3fe].map((o) => at(SYSTEM + o, o === 0x20 ? 4 : o === 0x3fe ? 2 : 1)), [0x44044444, 1, 0, 2, 0]);
    assert.deepEqual([at(MSTPCRB), at(MSTPCRD)], [0xffffffff, 0xffffffff]);
    assert.deepEqual([at(SYSTEM + 0x480, 1), at(SYSTEM + 0x481, 1)], [0, 1], 'SOSCCR, SOMCR');
    assert.deepEqual([at(PCNTR1), at(IELSR0)], [0, 0]);
    assert.equal(soc.pinLevel('P111'), null, 'P111 floating');
    assert.equal(at(0x20000100), 0x600d);
    assert.equal(soc.cpu.scs.vtor, start);
    assert.equal(soc.cpu.pc, start + 8, 'in its program');
    soc.bus.write(MSTPCRD, 4, 0xfffffff7);
    soc.bus.write(MSTPCRB, 4, 0xdfffffff);
    assert.deepEqual([at(AGT0 + 8, 1) & 3, at(BRR2, 1), at(SCR2, 1)], [3, 0xff, 0], 'AGTCR kept, SCI2 reset');
    assert.deepEqual(soc.cpu.log, []);
  });
}

test('#10124 RSTSR\'s flags: cleared by 0 only once read as 1, never set by a write; CWSF set by 1, not cleared by 0', () => {
  const soc = part(), { bus } = soc;
  bus.write(RSTSR0, 1, 0);
  assert.equal(bus.read(RSTSR0, 1), 1, 'not read before');
  bus.write(RSTSR0, 1, 0);
  assert.equal(bus.read(RSTSR0, 1), 0);
  bus.write(RSTSR0, 1, 0xff); bus.write(RSTSR1, 2, 0xffff); bus.write(RSTSR2, 1, 1); bus.write(RSTSR2, 1, 0);
  assert.deepEqual(flags(soc), [0, 0, 1]);
  assert.deepEqual(soc.cpu.log, []);
});

test('#10124 an AGT on LOCO counts on with its module stopped, and through a software reset; on PCLKB it stops', () => {
  const soc = part();
  setUp(soc, 0x40);
  const count = (s = soc) => { s.cpu.catchUp(); return s.agts[0].count; };
  soc.bus.write(MSTPCRD, 4, 0xffffffff);
  soc.runTo(1e10);
  assert.equal(count(), 9999 - 327, '10 ms of 32.768 kHz');
  soc.bus.write(AIRCR, 4, 0x05fa0004);
  soc.runTo(2e10);
  assert.ok(Math.abs(count() - (9999 - 655)) <= 1, `${count()}`);
  const pclkb = part();
  setUp(pclkb);
  pclkb.bus.write(MSTPCRD, 4, 0xffffffff);
  const stopped = count(pclkb);
  pclkb.runTo(1e10);
  assert.equal(count(pclkb), stopped);
  assert.deepEqual([...soc.cpu.log, ...pclkb.cpu.log], []);
});

test('#10124 VECTRESET: the core\'s alone, entered at its program; a load: a power-on', () => {
  const soc = part(0x4000);
  setUp(soc);
  soc.bus.write(AIRCR, 4, 0x05fa0001);
  soc.runTo(1e8);
  assert.deepEqual(flags(soc), [1, 0, 0]);
  assert.equal(soc.system.clocks.ICLK, 48e6);
  assert.equal(soc.pinLevel('P111'), 1);
  assert.equal(soc.cpu.pc, 0x4008);
  soc.bus.write(AIRCR, 4, 0x05fa0004);
  soc.runTo(2e8);
  soc.load({ segments: [] });
  assert.deepEqual(flags(soc), [1, 0, 0]);
  assert.deepEqual([soc.system.r[0x480], soc.agts[0].cr], [1, 0]);
  assert.deepEqual(soc.cpu.log.filter((m) => !/reset|vector|lock/i.test(m.message)), []);
});

test('#10124 the core\'s clock changed under an AGT on LOCO: no count more, none less', () => {
  const soc = part();
  setUp(soc, 0x40);
  for (let k = 1; k <= 20; k++) {
    soc.runTo(k * 1e9 + 3e8);
    soc.bus.write(SYSTEM + 0x20, 4, k & 1 ? 0x16010100 : 0x10010100);   // ICLK / 64, / 1
  }
  soc.runTo(1e11);
  soc.cpu.catchUp();
  assert.ok(Math.abs(soc.agts[0].count - (9999 - 3276)) <= 1, `${soc.agts[0].count}`);
  assert.deepEqual(soc.cpu.log, []);
});
