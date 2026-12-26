// The RA4M1 of the Arduino Uno R4 in the Cortex-M emulator (#10124; packages/silinx-cortexm/src/ra4m1*.js): C programs
// built by @silinx/clang-arm on its registers, their times and messages checked against values worked out apart from the
// clocks, the timers' counts and the UARTs' divisors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runRa, buildRa } from './ra4m1-lib.mjs';
import { Ra4m1Node, RA4M1_PINS, createRa4m1 } from '../packages/silinx-cortexm/src/index.js';

const log = (soc) => soc.cpu.log.map((l) => l.message);
const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a}, not ${b} ± ${by}`);

test('#10124 the clocks: MOCO / 16 at reset, HOCO at 48 MHz with PCLKB and FCLK halved; its write protection, MEMWAIT and a stopped source said', async () => {
  const cold = createRa4m1();
  assert.equal(cold.system.clocks.ICLK, 500e3);
  // (8.2.1, 10.2.2 to 10.2.5: the registers after a reset)
  assert.deepEqual([0x4001e020, 0x4001e01c, 0x40047000, 0x40047008].map((a) => cold.bus.read(a, 4)), [0x44044444, 0xffbfffbe, 0xffffffff, 0xffffffff]);
  assert.deepEqual([cold.bus.read(0x4001e026, 1), cold.bus.read(0x4001e0a0, 1), cold.bus.read(0x4001e036, 1)], [1, 2, 1]);   // MOCO, Low-voltage mode, HOCO off with a blank OFS1
  const soc = await runRa('int main(void) { clock48(); return 0; }');
  soc.runTo(1e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual(soc.system.clocks, { source: 'HOCO', system: 48e6, ICLK: 48e6, FCLK: 24e6, PCLKA: 48e6, PCLKB: 24e6, PCLKC: 48e6, PCLKD: 48e6 });
  assert.deepEqual(log(soc), []);
  const locked = await runRa('int main(void) { SCKSCR = 0; return 0; }');
  locked.runTo(1e9);
  assert.equal(locked.system.clocks.source, 'MOCO');
  assert.deepEqual(log(locked), ['SYSTEM\'s register at 0x4001E026 written while PRCR protects it (PRC0 is 0): the write is lost']);
  const bad = await runRa('int main(void) { PRCR = 0xA501; SCKSCR = 3; SCKDIVCR = 0x10010100; SCKSCR = 0; return 0; }');
  bad.runTo(1e9);
  assert.deepEqual(log(bad), ['SCKSCR selects MOSC, which does not run: the clock is kept', 'ICLK at 8 MHz, past the 4 MHz of the Low-voltage mode (OPCM in OPCCR)', 'ICLK at 48 MHz, past the 4 MHz of the Low-voltage mode (OPCM in OPCCR)', 'ICLK at 48 MHz needs a flash wait (MEMWAIT = 1): the part would fetch wrong instructions', 'PCLKB at 24 MHz, past the 4 MHz of the Low-voltage mode (OPCM in OPCCR)']);
});

test('#10124 the ports: P111 by PCNTR1 and PCNTR3, a pull-up read by PCNTR2, an open drain by its PFS; a PFS protected by PWPR said', async () => {
  const soc = await runRa(`volatile uint32_t up, low;
int main(void) {
  clock48();
  PCNTR1(1) |= 1u << 11;
  PCNTR3(1) = 1u << 11;
  PCNTR3(1) = 1u << 27;
  pfs();
  PFS(1, 5) = 0x10;
  up = PCNTR2(1) >> 5 & 1;
  while (PCNTR2(1) >> 5 & 1) { }
  low = 1;
  PFS(3, 4) = 0x45;
  PFS(3, 4) = 0x44;
  return 0;
}`);
  const seen = [];
  soc.onChange((pin, value) => seen.push([pin, value]));
  soc.runTo(1e9);
  assert.equal(soc.pinLevel('P105'), 1);
  assert.equal(soc.bus.read(0x20000000, 4) + soc.bus.read(0x20000004, 4), 1);
  soc.setInput('P105', 0);
  soc.runTo(2e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual(seen, [['P111', 0], ['P111', 1], ['P111', 0], ['P304', 0]]);   // (an open drain's 1: released)
  assert.deepEqual(log(soc), []);
  const locked = await runRa('int main(void) { PFS(1, 11) = 4; return 0; }');
  locked.runTo(1e9);
  assert.equal(locked.pinLevel('P111'), null);
  assert.deepEqual(log(locked), ['P111\'s PFS written while PWPR protects it (PFSWE is 0): the write is lost']);
});

test('#10124 AGT0 by the ICU: a millisecond of 3000 counts of PCLKB / 8, each interrupt once, its period on a pin; a stopped module said', async () => {
  const src = (start) => `volatile uint32_t ms;
void irq0(void) { IELSR(0) &= ~(1u << 16); ms++; PCNTR3(1) = ms & 1 ? 1u << 11 : 1u << 27; }
int main(void) {
  clock48();
  PCNTR1(1) |= 1u << 11;
  ${start}
  R16(AGT(0, 0)) = 3000 - 1;
  R8(AGT(0, 9)) = 1 << 4;
  IELSR(0) = 30;
  ISER = 1;
  R8(AGT(0, 8)) = 1;
  for (;;) __asm__("wfi");
}`;
  const soc = await runRa(src('MSTPCRD &= ~(1u << 3);'));
  const at = [];
  soc.onChange((pin, value, t) => at.push(t));
  soc.runTo(10.5e9);
  assert.equal(soc.bus.read(0x20000000, 4), 10);
  assert.equal(at.length, 11);   // (its direction set, then ten edges)
  for (let i = 2; i < at.length; i++) near(at[i] - at[i - 1], 1e9, 0.2e6, 'the period');
  assert.deepEqual(log(soc), []);
  const stopped = await runRa(src(''));
  stopped.runTo(5e9);
  assert.equal(stopped.bus.read(0x20000000, 4), 0);
  assert.deepEqual(log(stopped), ['AGT0 written while its module is stopped (MSTPCRD\'s bit 3 is 1): the write is lost']);
});

test('#10124 AGT0\'s compare match A and AGT1 counting its underflows', async () => {
  const soc = await runRa(`volatile uint32_t a, b;
void irq0(void) { IELSR(0) &= ~(1u << 16); a++; }
void irq1(void) { IELSR(1) &= ~(1u << 16); b++; }
int main(void) {
  clock48();
  MSTPCRD &= ~(3u << 2);
  R16(AGT(0, 0)) = 2400 - 1;
  R16(AGT(0, 2)) = 1000;
  R8(AGT(0, 14)) = 1;
  R16(AGT(1, 0)) = 5 - 1;
  R8(AGT(1, 9)) = 5 << 4;
  IELSR(0) = 31; IELSR(1) = 33; ISER = 3;
  R8(AGT(1, 8)) = 1;
  R8(AGT(0, 8)) = 1;
  for (;;) __asm__("wfi");
}`);
  let start = 0;
  const agt = soc.agts[0], write = agt.write.bind(agt);
  agt.write = (off, v) => { if (off === 8) start = soc.time; write(off, v); };
  // (100 us each, the match 1399 counts of 24 MHz after the start: the 21st at 2058.3 us)
  soc.runTo(2e9);
  soc.runTo(start + 2057e6);
  assert.equal(soc.bus.read(0x20000000, 4), 20);
  soc.runTo(start + 2060e6);
  assert.equal(soc.bus.read(0x20000000, 4), 21);
  assert.equal(soc.bus.read(0x20000004, 4), 4);
  assert.deepEqual(log(soc), []);
});

const UART = `
static void uart(uint8_t smr, uint8_t scr) {
  clock48();
  MSTPCRB &= ~(1u << 29);
  SCI2(2) = 0; SCI2(0) = smr; SCI2(1) = 156 - 1;
  pfs();
  PFS(3, 2) = 0x04010000; PFS(3, 1) = 0x04010000;
  SCI2(2) = scr;
}
`;
const BIT = 32 * 156 / 48e6 * 1e12;   // 104 us: 9615 baud

test('#10124 SCI2 on P302: a frame\'s bits of 104 us with its even parity, TEND as its stop bit begins; the character told', async () => {
  const soc = await runRa(`${UART}int main(void) { uart(0x20, 0x20); SCI2(3) = 0x55; while (!(SCI2(4) & 4)) { } SCI2(3) = 'A'; while (!(SCI2(4) & 4)) { } for (volatile int i = 0; i < 2000; i++) { } return 0; }`);   // (its stop bit's 104 us waited for)
  const edges = [], sent = [];
  soc.onChange((pin, value, t) => { if (pin === 'P302') edges.push([value, t]); });
  soc.sci('SCI2').onTransmit((b) => sent.push(b));
  soc.runTo(5e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual(sent, [0x55, 0x41]);
  // (idle 1; then start 0, 1 0 1 0 1 0 1 0, parity 0, stop 1)
  assert.deepEqual(edges.slice(0, 11).map(([v]) => v), [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  for (let i = 2; i < 10; i++) near(edges[i][1] - edges[i - 1][1], BIT, 30e3, `bit ${i}`);
  near(edges[10][1] - edges[9][1], 2 * BIT, 30e3, 'the last bit and the parity');
  assert.deepEqual(log(soc), []);
});

test('#10124 SCI2 on P301: an echo by RXI, from a terminal and from the pin; a framing error by ERI; an overrun', async () => {
  const src = `${UART}volatile uint32_t errors;
void irq0(void) { IELSR(0) &= ~(1u << 16); SCI2(3) = SCI2(5); }
void irq1(void) { errors |= SCI2(4) & 0x38; SCI2(4) &= ~0x38; IELSR(1) &= ~(1u << 16); }
int main(void) { IELSR(0) = 163; IELSR(1) = 166; ISER = MASK; uart(0, 0x70); for (;;) __asm__("wfi"); }`;
  const soc = await runRa(src.replace('MASK', '3'));
  const sent = [];
  soc.sci('SCI2').onTransmit((b) => sent.push(b));
  soc.setInput('P301', 1);
  soc.runTo(1e9);
  soc.sci('SCI2').receive(0x68);
  soc.runTo(5e9);
  const frame = (byte, stop) => { [0, ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), stop].forEach((v) => { soc.setInput('P301', v); soc.runTo(soc.ps + BIT); }); soc.setInput('P301', 1); soc.runTo(soc.ps + 20 * BIT); };
  frame(0x69, 1);
  assert.deepEqual(sent, [0x68, 0x69]);
  frame(0x6a, 0);
  assert.equal(soc.bus.read(0x20000000, 4), 0x10);
  assert.deepEqual(sent, [0x68, 0x69]);
  const over = await runRa(src.replace('MASK', '2'));
  over.setInput('P301', 1);
  over.runTo(1e9);
  over.sci('SCI2').receive(1);
  over.sci('SCI2').receive(2);
  over.runTo(5e9);
  assert.equal(over.bus.read(0x20000000, 4), 0x20);
  assert.deepEqual([...log(soc), ...log(over)], []);
});

test('#10124 the node: its pins by the part\'s names, a run\'s outputs; a block not modelled said once', async () => {
  const image = await buildRa('int main(void) { clock48(); PCNTR1(1) = (1u << 27) | (1u << 11); R32(0x4005C000) = 1; R32(0x4005C004) = 1; for (;;) { } }');
  const node = new Ra4m1Node({ image });
  const { outputs } = node.run(1e9);
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]), [['P111', 1]]);
  assert.ok(['P301', 'P302', 'P111', 'P014', 'P000'].every((p) => node.pins.includes(p)));
  assert.equal(new Set(RA4M1_PINS).size, RA4M1_PINS.length);
  assert.deepEqual(node.messages().map((m) => m.text), ['ADC0 is not modelled yet: its registers read 0 and ignore writes (at 0x4005C000)']);
});

test('#10124 the 16-bit and 8-bit registers: PODR at 0, PDR at 2, PORR at 8, POSR at 10, PIDR at 6; PmnPFS_HA and _BY its low bits', async () => {
  const soc = await runRa(`volatile uint32_t pidr;
int main(void) {
  R16(0x40040022) = 1u << 11;
  R16(0x4004002A) = 1u << 11;
  pidr = R16(0x40040026);
  R16(0x40040028) = 1u << 11;
  pfs();
  R8(0x40040800 + 0x40 + 4 * 6 + 3) = 5;
  R16(0x40040800 + 0x40 + 4 * 7 + 2) = 5;
  return 0;
}`);
  const seen = [];
  soc.onChange((pin, value) => seen.push([pin, value]));
  soc.runTo(1e9);
  assert.deepEqual(seen, [['P111', 0], ['P111', 1], ['P111', 0], ['P106', 1], ['P107', 1]]);
  assert.equal((soc.bus.read(0x20000000, 4) >>> 11) & 1, 1);
  assert.equal(soc.bus.read(0x40040020, 4), 0x00c00000 + 0x08c0);
  assert.deepEqual(log(soc), []);
});

test('#10124 the pins after a reset (19.2.5, note 2); a pull-up off on an output; P200 an input only; no bit-banding', () => {
  const soc = createRa4m1();
  const pfs = (port, n) => soc.bus.read(0x40040800 + 0x40 * port + 4 * n, 4) & ~2;
  assert.deepEqual([pfs(1, 8), pfs(1, 9), pfs(1, 10), pfs(2, 1), pfs(3, 0), pfs(9, 14), pfs(9, 15), pfs(1, 11)], [0x10010, 0x10000, 0x10010, 0x10, 0x10010, 0x10000, 0x10000, 0]);
  assert.equal(soc.pinLevel('P201'), 1);
  soc.bus.write(0x40040d03, 1, 0);
  soc.bus.write(0x40040d03, 1, 0x40);
  soc.bus.write(0x40040800 + 0x4c, 4, 0x55);   // P103: an open drain's 1, its pull-up on
  assert.equal(soc.pinLevel('P103'), null);
  soc.bus.write(0x40040040, 4, 0x00010001);
  assert.equal(soc.pin('P200').driven, null);
  assert.equal(soc.bus.read(0x40040040, 4), 0);
  assert.throws(() => soc.bus.read(0x42000000, 4), /no memory or device there/);
  assert.deepEqual(log(soc), []);
});

test('#10124 HOCOCR2 sets HOCO\'s frequency; MEMWAIT out of the High-speed mode said', async () => {
  const soc = await runRa('int main(void) { PRCR = 0xA503; OPCCR = 0; R8(0x4001E000) = 2 << 3; SCKDIVCR = 0x10010100; SCKSCR = 0; return 0; }');
  soc.runTo(1e9);
  assert.equal(soc.system.clocks.ICLK, 32e6);
  assert.deepEqual(log(soc), []);
  const low = await runRa('int main(void) { PRCR = 0xA501; MEMWAIT = 1; return 0; }');
  low.runTo(1e9);
  assert.deepEqual(log(low), ['MEMWAIT is 1 in the Low-voltage mode: only the High-speed mode allows it (OPCM in OPCCR)']);
});

test('#10124 AGT0 stopped by TSTOP: its count and reload FFFFh; a write while it counts, at once or at the underflow with a compare match on; 0 asks as it starts', () => {
  const soc = createRa4m1(), agt = 0x40084000;
  const set = (off, v, n = 1) => soc.bus.write(agt + off, n, v), count = () => soc.bus.read(agt, 2);
  soc.bus.write(0x40047008, 4, 0xfffffff7);
  soc.icu.links[0] = 30;
  set(0, 100, 2); set(8, 1);
  soc.agts[0].counts(10);
  assert.equal(count(), 90);
  set(0, 500, 2);
  assert.equal(count(), 500);
  set(14, 1); set(0, 40, 2);
  assert.equal(count(), 500);
  soc.agts[0].counts(501);
  assert.equal(count(), 40);
  assert.equal(soc.bus.read(agt + 8, 1), 0x23);
  set(8, 4);
  assert.deepEqual([count(), soc.bus.read(agt + 8, 1)], [0xffff, 0]);
  soc.icu.links[0] = 30;
  set(0, 0, 2); set(8, 1);
  assert.equal(soc.icu.links[0], 0x10000 + 30);
  assert.deepEqual(log(soc), []);
});

test('#10124 the UART\'s order: a frame of 1 first, TXI by TE and TIE set at once, TEI held until TDR is written, TEND a stop bit before the end; BRR kept while it runs', async () => {
  const soc = await runRa(`${UART}volatile uint32_t tx, te;
void irq0(void) { IELSR(0) &= ~(1u << 16); if (++tx <= 2) SCI2(3) = 0; else SCI2(2) = 0x24; }
void irq1(void) { te++; PCNTR3(1) = 1u << 11; SCI2(2) = 0x20; IELSR(1) &= ~(1u << 16); }
int main(void) { PCNTR1(1) |= 1u << 11; IELSR(0) = 164; IELSR(1) = 165; ISER = 3; uart(0, 0xA0); SCI2(1) = 9; for (;;) __asm__("wfi"); }`);
  const line = [];
  let end = 0;
  soc.onChange((pin, value, t) => { if (pin === 'P302') line.push([value, t]); if (pin === 'P111' && value) end = t; });
  soc.runTo(6e9);
  assert.deepEqual([soc.bus.read(0x20000000, 4), soc.bus.read(0x20000004, 4)], [3, 1]);
  assert.deepEqual(line.map(([v]) => v), [1, 0, 1, 0, 1]);
  near(line[1][1] - line[0][1], 10 * BIT, 30e3, 'the frame of 1');
  near(line[3][1] - line[1][1], 10 * BIT, 30e3, 'the first frame');
  near(end, line[4][1], 2e6, 'TEI as the stop bit begins');
  assert.deepEqual(log(soc), ['SCI2: BRR written while it transmits or receives (SCR\'s TE or RE is 1): the write is lost']);
});

test('#10124 an RXI that comes while its IR is 1 is kept, one; no character goes to RDR while an error\'s flag is 1', () => {
  const soc = createRa4m1(), sci = 0x40070040;
  soc.bus.write(0x40047000, 4, 0xdfffffff);
  soc.bus.write(sci + 2, 1, 0x50);
  soc.icu.links[0] = 163;
  const uart = soc.sci('SCI2'), IR = 0x10000;
  uart.received(1, 0);
  assert.equal(soc.bus.read(sci + 5, 1), 1);
  uart.received(2, 0);
  soc.bus.write(0x40006300, 4, 163);
  assert.equal(soc.icu.links[0], IR + 163);
  assert.equal(soc.bus.read(sci + 5, 1), 2);
  soc.bus.write(0x40006300, 4, 163);
  assert.equal(soc.icu.links[0], 163);
  uart.received(3, 0x10);
  uart.received(4, 0);
  assert.equal(soc.bus.read(sci + 5, 1), 3);
  assert.equal(soc.bus.read(sci + 4, 1) & 0x78, 0x10);
  assert.equal(soc.icu.links[0], 163);
});

test('#10124 PRC0 protects the clocks\' registers (12.2.1), HOCOCR2 and the oscillators\' waits too; AGT0 on its own underflows said', () => {
  const at = [0x00, 0x20, 0x26, 0x2a, 0x2b, 0x31, 0x32, 0x36, 0x38, 0xa2, 0xa5, 0x413, 0x480, 0x481, 0x490];
  for (const off of at) {
    const soc = createRa4m1(), a = 0x4001e000 + off, size = off === 0x20 ? 4 : 1, was = soc.bus.read(a, size);
    soc.bus.write(0x4001e3fe, 2, 0xa50a);   // (the others' sets open)
    soc.bus.write(a, size, was ^ 1);
    assert.equal(soc.bus.read(a, size), was, off.toString(16));
    assert.deepEqual(log(soc), [`SYSTEM's register at 0x${a.toString(16).toUpperCase()} written while PRCR protects it (PRC0 is 0): the write is lost`]);
  }
  const soc = createRa4m1();
  soc.bus.write(0x40047008, 4, 0xfffffff7);
  soc.bus.write(0x40084009, 1, 5 << 4);
  soc.bus.write(0x40084000, 2, 10);
  soc.bus.write(0x40084008, 1, 1);
  soc.agts[0].tick(1e6);
  assert.equal(soc.bus.read(0x40084000, 2), 10);
  assert.deepEqual(log(soc), ['AGT0 counts its own underflows (AGTMR1\'s TCK is 5): only AGT1 can; it does not count']);
});
