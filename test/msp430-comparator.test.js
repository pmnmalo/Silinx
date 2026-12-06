// The MSP430 emulator's Comparator_A+ (#7361, packages/silinx-msp430/src/comparator.js): the G2553's, as SLAU144 chapter
// 21 and SLAS735J have it: CA1 (P1.1) on the + terminal against the 0.5 VCC reference on the - one (CARSEL), CAOUT 1 above
// it (the data sheet's typical 0.48 VCC, 1.584 V at 3.3 V); the 0.25 VCC and the diode references; CA0 against CA7 (two
// pins); CAEX's exchange (the same CAOUT, the tie the other way) and CASHORT; CAIFG on CAOUT's rising or falling edge
// (CAIES) and its interrupt on the Comparator_A+ vector, cleared as it is taken; CAOUT on P1.7 (P1DIR, P1SEL) and P1.3
// (P1DIR, P1SEL, P1SEL2: SLAS735J tables 17, 19); Timer0_A3's CCI1B (table 12) capturing its edge; CAF's filter (1.5 µs);
// CAON off: CAOUT 0; a pin's digital level its voltage when none is given; the FR2433 has none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G2553, FR2433, cpuWith } from './msp430-lib.mjs';

const CACTL1 = 0x0059, CACTL2 = 0x005a;
// a G2553 whose program sets CACTL1 and CACTL2 (and `more`), then waits
function comparator(ctl1, ctl2, more = '', opts = {}) {
  const { cpu } = cpuWith(G2553, `
      mov.b #${ctl2}, &0x005A
      mov.b #${ctl1}, &0x0059
${more}
      jmp $`, { init: true, ...opts });
  cpu.run(200);
  return cpu;
}
const caout = (cpu) => cpu.bus.read8(CACTL2) & 1;

test('#7361 CA1 (P1.1) against the 0.5 VCC reference (CARSEL: on the - terminal): CAOUT 1 above 0.48 VCC; the 0.25 VCC and the diode references', () => {
  // CACTL1: CARSEL, CAREF_2, CAON; CACTL2: P2CA4 (CA1 on +)
  const cpu = comparator(0x68, 0x40);
  const at = (v) => { cpu.comparator.setInput('P1.1', v); cpu.run(10); return caout(cpu); };
  assert.deepEqual([at(1.2), at(1.58), at(1.59), at(3.0), at(0.5)], [0, 0, 1, 1, 0]);
  // CAREF_1: 0.24 × 3.3 = 0.792 V; CAREF_3: the diode's 0.49 V
  cpu.bus.write8(CACTL1, 0x58);
  assert.deepEqual([at(0.79), at(0.8)], [0, 1]);
  cpu.bus.write8(CACTL1, 0x78);
  assert.deepEqual([at(0.48), at(0.5)], [0, 1]);
  assert.equal(cpu.comparator.out, 1);
  assert.deepEqual(cpu.log, []);
});

test('#7361 CA0 (P1.0) on + against CA7 (P1.7) on -, no reference; CAEX the same CAOUT but at a tie; CASHORT a tie; CAON off: CAOUT 0', () => {
  // CACTL1: CAON; CACTL2: P2CA0 (CA0 on +), P2CA3..1 = 111 (CA7 on -)
  const cpu = comparator(0x08, 0x3c);
  cpu.comparator.setInput('P1.0', 1.0);
  cpu.comparator.setInput('P1.7', 2.0);
  cpu.run(10);
  assert.equal(caout(cpu), 0);
  cpu.comparator.setInput('P1.0', 2.5);
  assert.equal(caout(cpu), 1);
  cpu.bus.write8(CACTL1, 0x88);   // CAEX
  assert.equal(caout(cpu), 1, 'exchanged and inverted: the same');
  cpu.comparator.setInput('P1.0', 2.0);
  assert.equal(caout(cpu), 1, 'a tie, exchanged: 1');
  cpu.bus.write8(CACTL1, 0x08);
  assert.equal(caout(cpu), 0, 'a tie: 0');
  cpu.comparator.setInput('P1.0', 3.0);
  cpu.bus.write8(CACTL2, 0xbc);   // CASHORT
  assert.equal(caout(cpu), 0);
  cpu.bus.write8(CACTL2, 0x3c);
  cpu.bus.write8(CACTL1, 0x00);   // CAON off
  assert.equal(caout(cpu), 0);
});

test('#7361 CAIFG on CAOUT\'s rising edge (CAIES 0) or falling one (CAIES 1); its interrupt on the Comparator_A+ vector, CAIFG cleared as it is taken', () => {
  // CACTL1: CARSEL, CAREF_2, CAON, CAIE (CAIES 0: rising)
  const { cpu } = cpuWith(G2553, `
      mov.b #0x40, &0x005A
      mov.b #0x6A, &0x0059
      bis #0x18, SR
      jmp $
ca:   inc R5
      mov.b &0x0059, R6           ; CAIFG cleared as the interrupt is taken
      reti`, { vectors: '\t.org 0xFFF6\n\t.word ca', init: true });
  cpu.comparator.setInput('P1.1', 0.5);
  cpu.run(200);
  const go = (v) => { cpu.comparator.setInput('P1.1', v); cpu.run(100); return cpu.r[5]; };
  assert.deepEqual([go(2.0), go(0.5), go(2.0)], [1, 1, 2], 'rising edges only');
  assert.equal(cpu.r[6] & 1, 0);
  cpu.bus.write8(CACTL1, cpu.bus.read8(CACTL1) | 0x04);   // CAIES: falling
  assert.deepEqual([go(0.5), go(2.0)], [3, 3]);
  // (its interrupt off: CAIFG set, kept)
  cpu.bus.write8(CACTL1, 0x68);
  go(0.5);
  go(2.0);
  assert.equal(cpu.bus.read8(CACTL1) & 1, 1);
  assert.deepEqual(cpu.log, []);
});

test('#7361 CAOUT on P1.7 (P1DIR, P1SEL) and on P1.3 (P1DIR, P1SEL, P1SEL2); Timer0_A3\'s CCI1B captures its rising edge', () => {
  const cpu = comparator(0x68, 0x40, `
      bis.b #0x88, &0x0022        ; P1DIR: P1.3, P1.7
      bis.b #0x88, &0x0026        ; P1SEL
      bis.b #0x08, &0x0041        ; P1SEL2: P1.3's CAOUT
      mov.w #0x5100, &0x0164      ; TA0CCTL1: CM_1 (rising), CCIS_1 (CCI1B), CAP
      mov.w #0x0220, &0x0160      ; TA0CTL: SMCLK, continuous`);
  cpu.comparator.setInput('P1.1', 0.5);
  cpu.run(500);
  assert.deepEqual([cpu.ports.level('P1.7'), cpu.ports.level('P1.3'), cpu.bus.read16(0x0164) & 1], [0, 0, 0]);
  const count = cpu.timers[0].count;
  cpu.comparator.setInput('P1.1', 2.0);
  assert.deepEqual([cpu.ports.level('P1.7'), cpu.ports.level('P1.3')], [1, 1]);
  // (its count captured into TA0CCR1 at the edge, CCIFG set; CCI the input's level)
  assert.equal(cpu.bus.read16(0x0174), cpu.timers[0].count);
  assert.ok(cpu.bus.read16(0x0174) >= count);
  assert.deepEqual([cpu.bus.read16(0x0164) & 1, cpu.bus.read16(0x0164) & 0x08], [1, 0x08]);
  assert.deepEqual(cpu.log, []);
});

test('#7361 CAF: CAOUT changes 1.5 µs after its inputs; a pin\'s digital level is its voltage when none is given', () => {
  const cpu = comparator(0x68, 0x42);   // CACTL2: P2CA4, CAF
  cpu.comparator.setInput('P1.1', 2.0);
  const t0 = cpu.clocks.seconds();
  assert.equal(caout(cpu), 0, 'not yet');
  while (!caout(cpu)) cpu.step();
  const dt = cpu.clocks.seconds() - t0;
  assert.ok(dt >= 1.5e-6 && dt < 1.5e-6 + 6 / cpu.clocks.freq('MCLK'), `${dt} s`);
  // (no voltage given on P1.2: its level from outside, 0 or 3.3 V; CA2 on the + terminal)
  const d = comparator(0x68, 0x44);
  d.ports.setInput('P1.2', 1);
  assert.equal(caout(d), 1);
  d.ports.setInput('P1.2', 0);
  assert.equal(caout(d), 0);
});

test('#7361 the FR2433 has no Comparator_A+', () => {
  const { cpu } = cpuWith(FR2433, '\tnop');
  assert.equal(cpu.comparator, undefined);
});
