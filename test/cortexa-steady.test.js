// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The delays of a compiled ARM program passed without running each of their turns (#10589, packages/silinx-cortexa's steady.js and
// idle.js): when a condition changes, against the turns counted one by one; hand-written, compiled and random loops against the
// same core with every turn run: the registers, the flags, the memory, the clocks and the instructions at the end of each stretch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bus, Cpu, Idle } from '../packages/silinx-cortexa/src/index.js';
import { turnsAlike } from '../packages/silinx-cortexa/src/steady.js';
import { conditionHolds } from '../packages/silinx-cortexa/src/alu.js';
import { PsArm } from '../core/zynq-ps-arm.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { build as assemble } from './cortexa-lib.mjs';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const PS = psOfBoard('zybo-z7', '20');
const rng = (seed) => { let x = seed; return (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; }; };
const CONDS = { eq: 0, ne: 1, hs: 2, lo: 3, mi: 4, pl: 5, vs: 6, vc: 7, hi: 8, ls: 9, ge: 10, lt: 11, gt: 12, le: 13 };

test('#10589 the turns a comparison\'s condition stays the same: never more than counted one by one, and all of them but at a wrap', () => {
  const rnd = rng(77), flags = (a, b) => { const d = (a - b) >>> 0; return [d >>> 31, d === 0 ? 1 : 0, a >= b ? 1 : 0, ((a ^ b) & (a ^ d)) >>> 31]; };
  const near = () => ([0, 2 ** 31, 2 ** 32 - 1, rnd(2 ** 32 - 1)][rnd(4)] + rnd(400) - 200) >>> 0;
  let exact = 0, short = 0, none = 0;
  for (let k = 0; k < 20000; k++) {
    const v = near(), step = rnd(9) - 4 || 5, limit = rnd(4) ? (v + rnd(600) - 300) >>> 0 : near(), cond = rnd(14), swap = rnd(2);
    const at = (i) => { const x = (v + i * step) >>> 0; return conditionHolds(cond, ...(swap ? flags(limit, x) : flags(x, limit))); };
    let n = 1;
    while (n < 700 && at(n) === at(0)) n++;
    const a = { v, step }, b = { v: limit, step: 0 }, said = swap ? turnsAlike(cond, b, a) : turnsAlike(cond, a, b);
    if (n < 700) assert.ok(said <= n, `${cond} ${v} ${step} ${limit} ${swap}: ${said}, ${n} counted`);
    else if (said) assert.ok(said >= 1);
    if (said === 0) none++; else if (n < 700 && said === n) exact++; else if (n < 700) short++;
  }
  assert.ok(exact > 5000 && short < exact / 10, `${exact} exact, ${short} short, ${none} not said`);
  assert.equal(turnsAlike(14, { v: 1, step: 1 }, { v: 0, step: 0 }), Infinity);
  assert.equal(turnsAlike(3, { v: 0, step: 1 }, { v: 9, step: 1 }), 0);
  assert.equal(turnsAlike(3, { v: 0, step: 1 }, { v: 20000000, step: 0 }), 20000000);
});

const image = async (body) => assemble({ asm: `.global _start\n_start:\n${body}\n.ltorg\n` });
const both = (elf) => [true, false].map((pass) => new PsArm({ ps: PS, elf, pass }));
const state = (p) => ({ r: [...p.cpu.r], pc: p.cpu.pc, cpsr: p.cpu.cpsr, cycles: p.cpu.cycles, instructions: p.cpu.instructions, error: p.error, uart: p.model.uart.bytes, gpio: p.model.gpio,
  memory: Buffer.compare(Buffer.from(p.cpu.bus.byName.get('the on-chip memory').bytes), Buffer.from(p.other.cpu.bus.byName.get('the on-chip memory').bytes)) });
function same(elf, steps, why = '') {
  const [a, b] = both(elf);
  a.other = b; b.other = a;
  // (the instructions the core really ran)
  const step = a.cpu.step.bind(a.cpu);
  a.ran = 0;
  a.cpu.step = (n) => { a.ran++; return step(n); };
  let t = 0;
  for (const s of steps) { t += s; a.runTo(t); b.runTo(t); assert.deepEqual(state(a), state(b), `${why} at ${t} ps`); }
  return a;
}
const windows = (n, step) => Array.from({ length: n }, (_, i) => step + (i % 7) * 1501);

test('#10589 C delays, counted in the memory and in a register, up and down, by one and by more, nested: passed, the pin\'s changes at the same times', async () => {
  const elf = await compilePs(`#include <stdint.h>
#define G(o) (*(volatile uint32_t *)(0xE000A000u + (o)))
int main(void) {
  G(0x204) = 0x80; G(0x208) = 0x80;
  for (;;) {
    for (volatile uint32_t i = 0; i < 70000u; i++) { }
    G(0x40) ^= 0x80;
    for (volatile int i = 30000; i > 0; i -= 3) { }
    G(0x40) ^= 0x80;
    for (int k = 0; k < 40; k++) for (volatile int i = 0; i != 900; i++) { }
    G(0x40) ^= 0x80;
    for (int i = 0; i < 50000; i++) __asm__ volatile ("nop");
    G(0x40) ^= 0x80;
  }
}`);
  const p = same(elf, windows(60, 1e8));
  assert.ok(p.model.gpio.length > 8, `${p.model.gpio.length} changes`);
  assert.ok(p.ran < p.cpu.instructions / 20, `${p.ran} run of ${p.cpu.instructions} instructions`);
});

test('#10589 what is not the same at each turn is run: two counts multiplied, a pointer that moves, the loop\'s own code changed, flags from before', async () => {
  for (const [what, body] of [
    ['a pointer', ' ldr r1, =0x20000\nloop: str r0, [r1]\n add r1, r1, #4\n cmp r1, #0x28000\n movhs r1, #0x20000\n b loop'],
    ['a product', ' mov r0, #1\nloop: add r0, r0, r0, lsl #1\n b loop'],
    ['a carry', 'loop: adds r0, r0, #1\n adc r1, r1, #0\n b loop'],
    ['the code', ' adr r1, loop\n ldr r2, [r1]\nloop: mov r5, #1\n add r2, r2, #0\n str r2, [r1]\n eor r2, r2, #2\n b loop'],
    ['a Thumb loop', ' blx t\n.thumb\n.thumb_func\nt: adds r0, #1\n b t'],
  ]) assert.equal(same(await image(body), windows(30, 1e6), what).idle.passed, 0, what);
});

test('#10589 random loops of the instructions a delay is made of: the core with every turn run', async () => {
  let passed = 0, loops = 0;
  const N = 60, bodies = [];
  for (let seed = 1; seed <= N; seed++) {
    const rnd = rng(seed * 2654435761 >>> 0), R = () => `r${rnd(6)}`, I = () => `#${[1, 1, 2, 4, 3, 0, 8, 255][rnd(8)]}`, M = () => `[r7, #${4 * rnd(3)}]`, C = () => Object.keys(CONDS)[rnd(14)];
    const one = [() => `ldr ${R()}, ${M()}`, () => `str ${R()}, ${M()}`, () => { const r = R(); return `add ${r}, ${r}, ${I()}`; }, () => { const r = R(); return `sub ${r}, ${r}, ${I()}`; },
      () => `mov ${R()}, ${rnd(2) ? R() : I()}`, () => `add ${R()}, ${R()}, ${R()}`, () => `sub ${R()}, ${R()}, ${R()}`, () => `rsb ${R()}, ${R()}, ${I()}`, () => 'nop', () => `cmp ${R()}, ${rnd(2) ? 'r6' : I()}`,
      () => `movw ${R()}, #${rnd(65536)}`, () => { const r = R(); return `ldr ${r}, [r7]\n add ${r}, ${r}, #1\n str ${r}, [r7]`; }];
    const init = Array.from({ length: 6 }, (_, k) => ` ldr r${k}, =${[rnd(1000), 0x7fffff00 + rnd(256), 0xffffff00 + rnd(256), rnd(2 ** 32 - 1)][rnd(4)] >>> 0}`).join('\n');
    const turn = Array.from({ length: 1 + rnd(5) }, () => ` ${one[rnd(one.length)]()}`).join('\n'), r = R();
    const close = [` cmp ${r}, r6\n b${C()} loop`, ` subs ${r}, ${r}, #${1 + rnd(3)}\n b${C()} loop`, ` adds ${r}, ${r}, #1\n b${C()} loop`, ` cmp r6, ${r}\n b${C()} loop`, ` cmp ${r}, r6\n add${C()} r8, r8, #1\n b loop`][rnd(5)];
    bodies.push(` ldr r7, =0x20000\n ldr r6, =${rnd(2) ? 5000 + rnd(20000) : 0x80000000 + rnd(3000)}\n${init}\nloop:\n${turn}\n${close}\n add r9, r9, #1\n b loop`);
  }
  for (const [k, body] of bodies.entries()) {
    const p = same(await image(body), windows(12, 2.3e7), `loop ${k + 1}:\n${body}\n`);
    loops += p.idle.passed > 100; passed += p.idle.passed;
  }
  assert.ok(loops > N / 3, `${loops} of ${N} loops passed, ${passed} turns`);
});

test('#10589 a store to a register, a read-only memory\'s or a peripheral\'s word is no count', () => {
  // ldr r0, [r1]; add r0, r0, #1; str r0, [r1]; b
  const code = [0xe5910000, 0xe2800001, 0xe5810000, 0xeafffffb].flatMap((w) => [w & 255, (w >>> 8) & 255, (w >>> 16) & 255, w >>> 24]);
  for (const [device, passes] of [[false, true], [true, false]]) {
    const bus = new Bus();
    let v = 0;
    bus.memory('ram', 0, 1024);
    bus.load(0, code);
    if (device) bus.device('count', 0x1000, 4, { read: () => v, write: (off, size, x) => { v = x; } }); else bus.memory('data', 0x1000, 4);
    const cpu = new Cpu({ bus });
    cpu.r[1] = 0x1000;
    // (devices that wrongly say nothing was done: the word is still no memory's)
    const idle = new Idle(cpu, { look() {}, still: () => Infinity });
    idle.run(40000);
    assert.deepEqual([bus.read(0x1000, 4), cpu.instructions, idle.passed > 0], [10000, 40000, passes]);
  }
});
