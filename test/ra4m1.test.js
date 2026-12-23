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
  assert.deepEqual(log(bad), ['SCKSCR selects MOSC, which does not run: the clock is kept', 'ICLK at 48 MHz needs a flash wait (MEMWAIT = 1): the part would fetch wrong instructions']);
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
  soc.runTo(2.09e9);   // (100 us each: 20 underflows, 21 matches)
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

test('#10124 SCI2 on P302: a frame\'s bits of 104 us with its even parity, TEND at its end; the character told', async () => {
  const soc = await runRa(`${UART}int main(void) { uart(0x20, 0x20); SCI2(3) = 0x55; while (!(SCI2(4) & 4)) { } SCI2(3) = 'A'; while (!(SCI2(4) & 4)) { } return 0; }`);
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
void irq1(void) { IELSR(1) &= ~(1u << 16); errors |= SCI2(4) & 0x38; SCI2(4) &= ~0x38; }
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
  const image = await buildRa('int main(void) { clock48(); PCNTR1(1) = (1u << 27) | (1u << 11); R32(0x40078000) = 1; R32(0x40078004) = 1; for (;;) { } }');
  const node = new Ra4m1Node({ image });
  const { outputs } = node.run(1e9);
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]), [['P111', 1]]);
  assert.ok(['P301', 'P302', 'P111', 'P014', 'P000'].every((p) => node.pins.includes(p)));
  assert.equal(new Set(RA4M1_PINS).size, RA4M1_PINS.length);
  assert.deepEqual(node.messages().map((m) => m.text), ['GPT0 is not modelled yet: its registers read 0 and ignore writes (at 0x40078000)']);
});
