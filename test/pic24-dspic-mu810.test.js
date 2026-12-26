// The dsPIC33EP512MU810 assembled (#5506, packages/silinx-pic24/src/dspic/mu810.js, osc.js, config.js, mu810-rest.js): its configuration
// words, its oscillator and PLL, its ports and change notification, its pin select, timers, UARTs, watchdog and external
// interrupts at its own registers, and what is not emulated said. The figures are DS70616G's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMu810, dspAssemble, parseMu810Hex } from '../packages/silinx-pic24/src/dspic/index.js';
import { writeHex } from '../packages/silinx-pic24/src/index.js';

const OSCCON = 0x742, CLKDIV = 0x744, PLLFBD = 0x746, OSCTUN = 0x748, RCON = 0x740;
const CONFIG = { FOSCSEL: 0xf80006, FOSC: 0xf80008, FWDT: 0xf8000a, FICD: 0xf8000e };
const port = (p, off) => 0xe00 + 16 * 'ABCDEFG'.indexOf(p) + { TRIS: 0, PORT: 2, LAT: 4, ODC: 6, CNEN: 8, CNPU: 10, CNPD: 12, ANSEL: 14 }[off];

// the device with a program at 0x200 (none: NOPs), its watchdog off in the hardware, its JTAG port off, unless config says
function chip({ lines = [], config = {}, vectors = {}, ...opts } = {}) {
  const { words, labels } = dspAssemble(lines, { org: 0x200 }), program = new Array(0x1000).fill(0);
  program[0] = 0x040200;   // (goto 0x200)
  for (const [irq, l] of Object.entries(vectors)) program[(0x14 + 2 * irq) >> 1] = labels[l];
  words.forEach((w, i) => { program[0x100 + i] = w; });
  const map = new Map(Object.entries({ FWDT: 0x7f, FICD: 0xdf, ...config }).map(([k, v]) => [CONFIG[k], v]));
  const d = createMu810({ program, config: map, ...opts });
  return { ...d, w: (a, v) => d.cpu.wr(a, v, 0), r: (a) => d.cpu.rd(a, 0), texts: () => d.cpu.log.map((l) => l.text) };
}
const unlockLow = (d, v) => { for (const b of [0x46, 0x57, v]) d.cpu.wr(OSCCON, b, 1); };
const unlockHigh = (d, v) => { for (const b of [0x78, 0x9a, v]) d.cpu.wr(OSCCON + 1, b, 1); };
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a / b - 1) < tol, `${a} for ${b}`);

test('#5506 erased configuration words: the FRC over FRCDIV (7.37 MHz), the watchdog on, the JTAG port on RA0, RA1, RA4, RA5; the registers\' reset values', () => {
  const d = createMu810();
  assert.deepEqual([d.osc.source, d.osc.fosc, d.wdt.enabled, d.ports.jtag], ['FRCDIV', 7.37e6, true, { RA0: 'TMS', RA1: 'TCK', RA4: 'TDI', RA5: 'TDO' }]);
  near(d.wdt.period, 131.072);
  const v = (a) => d.mcu.get(a).toString(16);
  assert.deepEqual([OSCCON, CLKDIV, PLLFBD, OSCTUN, RCON].map(v), ['7700', '3040', '30', '0', '3']);
  assert.deepEqual([...'ABCDEFG'].map((p) => v(port(p, 'TRIS'))), ['c6ff', 'ffff', 'f01e', 'ffff', '3ff', '313f', 'f3c3']);
  assert.deepEqual([...'ABCDEFG'].map((p) => v(port(p, 'ANSEL'))), ['6c0', 'ffff', '601e', 'c0', '3ff', '0', '3c0']);
  assert.deepEqual([0x222, 0x232, 0x252, 0x2b2].map(v), ['110', '110', '110', '110'], 'UxSTA');
  assert.deepEqual([0x102, 0x10c, 0x138].map(v), ['ffff', 'ffff', 'ffff'], 'PRx');
  assert.deepEqual(d.cpu.log, []);
});

test('#5506 each source of FNOSC, and the PLL at its reset values: PRIPLL 50 MHz from the 8 MHz crystal, FRCPLL 46.06 MHz', () => {
  const at = (n) => { const d = chip({ config: { FOSCSEL: n, FOSC: 0x5a } }); assert.deepEqual(d.texts(), []); return d; };
  const fosc = [7.37e6, 46.0625e6, 8e6, 50e6, 32768, 32768, 460625, 7.37e6];
  fosc.forEach((f, n) => { const d = at(n); near(d.osc.fosc, f); near(d.mcu.config.oscillator.fosc, f); near(d.mcu.fcy, f / 2); });
  assert.deepEqual(fosc.map((_, n) => (at(n).r(OSCCON) >> 5) & 1), [0, 1, 0, 1, 0, 0, 0, 0], 'LOCK');
});

test('#5506 a program that sets the PLL for 70 MIPS from the crystal and switches to it, as the unlock sequences ask; without them nothing', () => {
  const d = chip({ config: { FOSCSEL: 0, FOSC: 0x5a } });
  d.w(CLKDIV, 0x3000); d.w(PLLFBD, 68);
  d.w(OSCCON, 0x0301);
  assert.equal(d.osc.source, 'FRC', 'locked');
  unlockHigh(d, 3); unlockLow(d, 1);
  assert.deepEqual([d.osc.source, d.osc.fosc, d.mcu.fcy, d.r(OSCCON).toString(16), d.texts()], ['PRIPLL', 140e6, 70e6, '3320', []]);
  // a reset but a power-on's leaves the clock as it is
  d.cpu.reset('MCLR');
  assert.deepEqual([d.osc.fosc, d.r(PLLFBD), d.r(CLKDIV), d.r(RCON) & 0x80], [140e6, 68, 0x3000, 0x80]);
  d.cpu.reset('power-on');
  assert.deepEqual([d.osc.source, d.r(PLLFBD), d.r(CLKDIV)], ['FRC', 48, 0x3040]);
});

test('#5506 the clock\'s warnings: the PLL out of its ranges, Fosc above 140 MHz, one PLL to the other, FCKSM off, no crystal; OSCTUN and DOZE', () => {
  const d = chip({ config: { FOSCSEL: 3, FOSC: 0x5a } });
  d.w(CLKDIV, 0x3000); d.w(PLLFBD, 98);
  assert.deepEqual(d.texts(), ['the PLL\'s VCO is at 400 MHz: the data sheet\'s range is 120 to 340 MHz', 'Fosc 200 MHz, above the device\'s 140 MHz']);
  const i = chip({ config: { FOSCSEL: 3, FOSC: 0x5a } });
  i.w(CLKDIV, 0x309e); i.w(PLLFBD, 0x1ff);
  assert.ok(i.texts().includes('the PLL\'s input after PLLPRE is 0.25 MHz: the data sheet\'s range is 0.8 to 8 MHz'));
  assert.ok(i.texts().includes('CLKDIV\'s PLLPOST is 10, a reserved value'));
  const e = chip({ config: { FOSCSEL: 3, FOSC: 0x5a } });
  unlockHigh(e, 1); unlockLow(e, 1);
  assert.deepEqual([e.osc.source, e.r(OSCCON) & 1, e.texts()], ['PRIPLL', 0, ['OSWEN: no direct switch between FRCPLL and PRIPLL, through the FRC first: the clock unchanged']]);
  const f = chip({ config: { FOSCSEL: 0, FOSC: 0xda } });
  unlockHigh(f, 2); unlockLow(f, 1);
  assert.deepEqual([f.osc.source, f.texts()], ['FRC', ['OSWEN: clock switching is disabled (FOSC\'s FCKSM)']]);
  assert.deepEqual(chip({ config: { FOSCSEL: 2, FOSC: 0x5b } }).texts(), ['the oscillator PRI gives no clock (FOSC\'s POSCMD: the primary oscillator disabled)']);
  const g = chip({ config: { FOSCSEL: 0, FOSC: 0x5a } });
  g.w(OSCTUN, 0x1f); near(g.osc.fosc, 7.37e6 * 1.11625);
  g.w(OSCTUN, 0x20); near(g.osc.fosc, 7.37e6 * 0.88);
  g.w(OSCTUN, 0);
  g.w(CLKDIV, 0x3800); near(g.mcu.fcy, 7.37e6 / 16); near(g.mcu.fpb, 7.37e6 / 2);
  g.w(CLKDIV, 0x1800); assert.equal(g.r(CLKDIV), 0x3800, 'DOZE held while DOZEN is set');
  g.w(CLKDIV, 0x0000); g.w(CLKDIV, 0x0000); g.w(CLKDIV, 0x0800); assert.equal(g.r(CLKDIV), 0, 'no DOZEN with DOZE 0');
  assert.deepEqual(g.texts(), []);
});

test('#5506 the ports: a pin out and in, the open drain, the pulls, an analog pin read as 0, RG2 and RG3 inputs only, a pin the chip has not', () => {
  const d = chip(), out = [];
  d.ports.onChange((p, v) => out.push([p, v]));
  d.w(port('D', 'TRIS'), 0xfff7); d.w(port('D', 'LAT'), 8);
  assert.deepEqual([out, d.r(port('D', 'PORT')) & 8], [[['RD3', 0], ['RD3', 1]], 8]);
  d.w(port('D', 'ODC'), 8); assert.equal(d.ports.level('RD3'), null, 'an open drain at 1');
  d.w(port('D', 'CNPU'), 8); assert.equal(d.ports.level('RD3'), 1);
  d.ports.setInput('RB3', 1);
  assert.equal(d.r(port('B', 'PORT')) & 8, 0, 'analog');
  d.w(port('B', 'ANSEL'), 0xfff7); assert.equal(d.r(port('B', 'PORT')) & 8, 8);
  for (const r of ['TRIS', 'LAT', 'CNPU', 'CNPD']) { d.w(port('G', r), 0xffff); assert.equal(d.r(port('G', r)), 0xf3c3, r); }
  d.w(port('G', 'LAT'), 0); d.ports.setInput('RG2', 1); assert.equal(d.r(port('G', 'PORT')) & 0xc, 4);
  d.w(port('E', 'ODC'), 0xffff); assert.equal(d.r(port('E', 'ODC')), 0);
  assert.throws(() => d.ports.setInput('RF7', 1), /the dsPIC33EP512MU810 has/);
  assert.deepEqual(d.texts(), []);
});

test('#5506 the change notification: either edge of a pin CNENx enables, IRQ 19, none of the others', () => {
  const d = chip(), flag = () => { const v = (d.r(0x802) >> 3) & 1; d.w(0x802, 0); return v; };
  d.ports.setInput('RD6', 1); d.ports.setInput('RD7', 1); flag();
  d.w(port('D', 'ANSEL'), 0); d.w(port('D', 'CNEN'), 0x40);
  d.ports.setInput('RD6', 0); assert.equal(flag(), 1);
  d.ports.setInput('RD6', 1); assert.equal(flag(), 1);
  d.ports.setInput('RD7', 0); assert.equal(flag(), 0);
});

test('#5506 a program: Timer1\'s interrupt toggles RA0 every 1000 cycles of a 70 MIPS clock', () => {
  const lines = ['bclr 0x0e00, #0', 'mov #999, w0', 'mov w0, 0x0102', 'bset 0x0820, #3', 'mov #0x8000, w0', 'mov w0, 0x0104', 'l: bra l', 'isr: btg 0x0e04, #0', 'bclr 0x0800, #3', 'retfie'];
  const d = chip({ lines, vectors: { 3: 'isr' }, fcy: 70e6 }), at = [];
  d.ports.onChange((p) => { if (p === 'RA0') at.push(d.mcu.time); });
  d.mcu.runTo(110e6);
  assert.deepEqual([at.length, d.texts()], [8, []]);
  const t = at.slice(1).map((v, i) => v - at[i]).slice(1);
  for (const v of t) assert.ok(Math.abs(v - 1000 * 1e12 / 70e6) < 4.5 * 1e12 / 70e6, `${v}`);   // (the branch it interrupts takes 4 cycles)
});

test('#5506 an interrupt\'s entry: 13 cycles, 9 with CORCON\'s VAR', () => {
  for (const [corcon, cycles] of [[0x20, 13], [0x8020, 9]]) {
    const d = chip({ lines: ['nop', 'nop', 'isr: nop'], vectors: { 3: 'isr' } });
    d.w(0x44, corcon); d.w(0x820, 8); d.w(0x800, 8);
    const c0 = d.cpu.cycles, pc = d.cpu.pc;
    d.cpu.step();
    assert.notEqual(d.cpu.pc, pc);
    assert.equal(d.cpu.cycles - c0 - (d.cpu.pc === 0x204 ? 0 : 1), cycles);
  }
});

test('#5506 Timer6 to Timer9 and their 32-bit pairs, each with its interrupt; Timer1 on the secondary oscillator, a TxCK pin not emulated', () => {
  for (const [tmr, pr, con, irq] of [[0x106, 0x10c, 0x110, 7], [0x10a, 0x10e, 0x112, 8], [0x122, 0x128, 0x12c, 47], [0x126, 0x12a, 0x12e, 48], [0x130, 0x136, 0x13a, 51], [0x134, 0x138, 0x13c, 52]]) {
    const d = chip({ fcy: 1e6 }), flag = () => (d.r(0x800 + 2 * (irq >> 4)) >> (irq & 15)) & 1;
    d.w(pr, 99); d.w(con, 0x8010);
    d.mcu.runTo(790e6); assert.deepEqual([d.r(tmr) > 95, flag()], [true, 0], `irq ${irq}`);
    d.mcu.runTo(810e6); assert.equal(flag(), 1);
  }
  const w = chip({ fcy: 1e6 });
  w.w(0x136, 0x86a0); w.w(0x138, 1); w.w(0x13a, 0x8008);
  w.mcu.runTo(99e9); assert.equal(w.r(0x806) & 0x10, 0);
  w.mcu.runTo(101e9); assert.equal(w.r(0x806) & 0x18, 0x10, 'Timer9\'s, after 100000');
  const s = chip({ fcy: 1e6 });
  unlockLow(s, 2); s.w(0x104, 0x8002);
  s.mcu.runTo(100e9); assert.ok(Math.abs(s.r(0x100) - 3276) <= 1); assert.deepEqual(s.texts(), []);
  const n = chip({ fcy: 1e6 });
  n.w(0x104, 0x8002);
  assert.deepEqual(n.texts(), ['a timer\'s external clock input (TCS with TxCK): not emulated, it counts nothing']);
});

// DS70362 11.5's note and figure 11-4
test('#11052, #11053 a timer\'s flag: one cycle after TMRx reaches PRx, whatever its prescaler, once a period; none with a period of 0', () => {
  const T1IF = (d) => (d.r(0x800) >> 3) & 1;
  for (const [tckps, k] of [[0, 1], [1, 8], [2, 64], [3, 256]]) {
    const d = chip({ fcy: 1e6 });
    d.mcu.runTo(10e6);   // (past the reset's GOTO: a cycle an instruction)
    d.w(0x102, 9); d.w(0x104, 0x8000 | tckps << 4);
    const t0 = d.mcu.time, us = (n) => d.mcu.runTo(t0 + n * 1e6), first = 9 * k + 1;
    for (const n of [0, 1, 2]) {
      const t = first + n * 10 * k;
      us(t - 1); assert.equal(T1IF(d), 0, `1:${k}: none before ${t}`);
      us(t); assert.deepEqual([T1IF(d), d.r(0x100)], [1, k === 1 ? 0 : 9], `1:${k}: at ${t}`);
      d.w(0x800, 0);
    }
    assert.deepEqual(d.texts(), []);
  }
  // T1CON written again while TMR1 is PR1: the flag once; TMR1 written with PR1's value: another match
  const d = chip({ fcy: 1e6 });
  d.w(0x102, 9); d.w(0x104, 0x8010);
  d.mcu.runTo(d.mcu.time + 74e6);
  assert.deepEqual([T1IF(d), d.r(0x100)], [1, 9]);
  d.w(0x800, 0); d.w(0x104, 0x8010);
  d.mcu.runTo(d.mcu.time + 4e6); assert.deepEqual([T1IF(d), d.r(0x100)], [0, 9]);
  d.w(0x100, 9);
  d.mcu.runTo(d.mcu.time + 3e6); assert.equal(T1IF(d), 1);
  for (const [prs, con, irqs] of [[[0x102], 0x104, [3]], [[0x10c], 0x110, [7]], [[0x10c, 0x10e], 0x110, [7, 8]]]) {
    const z = chip({ fcy: 1e6 });
    for (const a of prs) z.w(a, 0);
    z.w(con, prs.length > 1 ? 0x8018 : 0x8010);
    z.mcu.runTo(5e9);
    assert.deepEqual(irqs.map((i) => (z.r(0x800) >> i) & 1), irqs.map(() => 0));
  }
});

test('#5506 the UARTs: UART1 out on the pin PPS maps, UART4 in, UARTEN alone turning the receiver on; IOLOCK holds the mapping', () => {
  const d = chip({ fcy: 16e6 }), sent = [];
  d.uarts[0].onTransmit((b) => sent.push(b));
  d.w(0x680 + 2 * 9, 0x0100);                 // RP101 (RF5): U1TX
  d.w(0x6a0 + 2 * 28, 68);                    // U4RX: RP68 (RD4)
  d.w(0x228, 103); d.w(0x220, 0x8000); d.w(0x222, 0x0400);
  d.w(0x2b8, 103); d.w(0x2b0, 0x8000);
  d.ports.onChange((p, v) => { if (p === 'RF5' && v != null) d.ports.setInput('RD4', v); });
  d.w(0x224, 0x55); d.w(0x224, 0xa3);
  d.mcu.runTo(3e9);
  assert.deepEqual([sent, d.r(0x2b6), d.r(0x2b6), d.r(0x222).toString(16)], [[0x55, 0xa3], 0x55, 0xa3, '510']);
  assert.deepEqual([(d.r(0x80a) >> 8) & 1, (d.r(0x800) >> 12) & 1, d.texts()], [1, 1, []], 'U4RX, U1TX');
  d.w(0x222, 0xffff); assert.equal(d.r(0x222) & 0x1000, 0, 'no URXEN');
  unlockLow(d, 0x40); d.w(0x6a0 + 2 * 28, 5);
  assert.deepEqual([d.r(0x6a0 + 2 * 28), d.texts()], [68, ['a PPS register written while OSCCON\'s IOLOCK is set: unchanged']]);
});

test('#5506 the pin select\'s numbers: each output pin of the RPORs, an input on an RPI pin, INT0 on RD0 and INT2 mapped', () => {
  const d = chip();
  const pin = (n) => `R${' ABCDEFG'[n >> 4]}${n & 15}`;
  const pairs = { 0: [64, 65], 4: [79, 80], 5: [82, 84], 6: [85, 87], 11: [104, 108], 14: [120, 125], 15: [126, 127] };
  for (const [n, [lo, hi]] of Object.entries(pairs)) {
    d.w(0x680 + 2 * n, 0x1b01);
    assert.deepEqual([d.pps.outputPins('U1TX'), d.pps.outputPins('U3TX')], [[pin(lo)], [pin(hi)]], `RPOR${n}`);
    d.w(0x680 + 2 * n, 0);
  }
  d.w(0x6a0 + 2, 49); assert.equal(d.pps.inputPin('INT2'), 'RC1');
  d.w(0x6a0 + 2, 0); assert.equal(d.pps.inputPin('INT2'), null, 'Vss');
  d.w(0x6a0 + 2, 121); d.w(port('G', 'ANSEL'), 0);
  for (const p of ['RD0', 'RG9']) { d.ports.setInput(p, 0); d.ports.setInput(p, 1); }
  assert.deepEqual([d.r(0x800) & 1, (d.r(0x802) >> 13) & 1], [1, 1]);
});

test('#5506 the watchdog: FWDTEN\'s and the software\'s, its periods, its window, its reset', () => {
  const period = (f) => chip({ config: { FWDT: f } }).wdt.period;
  for (const [f, s] of [[0x60, 1e-3], [0x70, 4e-3], [0x6f, 32.768], [0x7f, 131.072]]) near(period(f), s);
  const d = chip({ config: { FWDT: 0x60 }, fcy: 1e6 });
  assert.equal(d.wdt.enabled, false);
  d.w(RCON, 0x20); d.mcu.runTo(1.1e9);
  assert.deepEqual([d.r(RCON) & 0x30, d.texts()], [0x10, ['the watchdog timed out (1.00 ms): the device resets']]);
  const w = chip({ lines: ['clrwdt', 'l: bra l'], config: { FWDT: 0xa0 }, fcy: 1e6 });
  w.mcu.runTo(20e6);
  assert.equal(w.texts()[0], 'CLRWDT before the watchdog\'s window (1.00 ms): the device resets');
});

test('#5506 a peripheral that is not emulated: said once when it is turned on, not when its register is written with it off; a flash write ends at once', () => {
  const NAME = /: not emulated on the dsPIC33EP512MU810, its registers are memory$/;
  const d = chip();
  for (const [a, off, on] of [[0x280, 0x0020, 0x8000], [0x400, 0x0480, 0x0000], [0x1c0, 0x0400, 0x8000], [0x640, 0, 0x8000], [0xbe0, 0, 0x8000], [0xa94, 0, 0x8000]]) {
    const n = d.texts().length;
    d.w(a, off); assert.equal(d.texts().length, n, a.toString(16));
    d.w(a, on); d.w(a, on); assert.equal(d.texts().length, n + 1, a.toString(16));
  }
  d.w(0x728, 0xc001);
  assert.equal(d.r(0x728), 0x4001);
  assert.ok(d.texts().every((t) => NAME.test(t)));
  assert.equal(d.texts()[0], 'DCICON1\'s DCIEN, the data converter interface: not emulated on the dsPIC33EP512MU810, its registers are memory');
  assert.equal(d.texts().at(-1), 'NVMCON\'s WR, the program\'s writes to the flash: not emulated on the dsPIC33EP512MU810, its registers are memory');
});

test('#5506 a HEX file: its program and its configuration words run at 70 MIPS, the DSP engine\'s MAC on UART1; what is past the flash\'s end said', () => {
  const lines = [
    'mov #0x3000, w0', 'mov w0, 0x0744', 'mov #68, w0', 'mov w0, 0x0746',
    'mov #0x0743, w1', 'mov #0x78, w2', 'mov #0x9a, w3', 'mov #3, w0', 'mov.b w2, [w1]', 'mov.b w3, [w1]', 'mov.b w0, [w1]',
    'mov #0x0742, w1', 'mov #0x46, w2', 'mov #0x57, w3', 'mov #1, w0', 'mov.b w2, [w1]', 'mov.b w3, [w1]', 'mov.b w0, [w1]',
    'w: btst 0x0742, #5', 'bra z, w',
    'mov #0x0100, w0', 'mov w0, 0x0692', 'mov #37, w0', 'mov w0, 0x0228', 'mov #0x8000, w0', 'mov w0, 0x0220', 'mov #0x0400, w0', 'mov w0, 0x0222',
    'bset 0x0044, #0', 'mov #6, w4', 'mov #7, w5', 'clr A', 'mac w4*w5, A', 'mac w4*w5, A', 'mov 0x0022, w6', 'mov w6, 0x0224', 'e: bra e',
  ];
  const hex = (words, at) => writeHex(words, at).replace(':00000001FF\n', ''), end = ':00000001FF\n';
  const text = hex([0x040200, 0], 0) + hex(dspAssemble(lines, { org: 0x200 }).words, 0x200) + hex([0x78, 0x5a, 0x7f, 0xff, 0xdf], 0xf80006) + end;
  const { program, config, warnings } = parseMu810Hex(text);
  assert.deepEqual([program.length, warnings, [...config.keys()].map((a) => a.toString(16))], [0x2ac00, [], ['f80006', 'f80008', 'f8000a', 'f8000c', 'f8000e']]);
  const d = createMu810({ program, config }), sent = [];
  assert.equal(d.osc.source, 'FRC');
  d.uarts[0].onTransmit((b, t) => sent.push([b, t]));
  d.mcu.runTo(300e6);
  assert.deepEqual([d.mcu.fcy, sent.map(([b]) => b), d.pps.outputPins('U1TX'), d.cpu.log], [70e6, [84], ['RF5'], []]);
  assert.deepEqual(parseMu810Hex(hex([1], 0x55800) + end).warnings, ['1 program word(s) beyond the flash\'s end (0x557FE) ignored']);
});
