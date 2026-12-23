// The Cortex-A9 emulator's Thumb state against the Cortex-M4's emulator (#4690; packages/silinx-cortexm, another decoder,
// written apart, for another profile of the same instruction set) and against LLVM's disassembler, on encodings, not on
// assembly: every 16-bit one, and thousands of 32-bit ones over the whole space. Where both cores run an instruction the
// registers, the flags, the IT block, the next address and the memory are the same; where one does not, its reason is one of
// those listed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '@silinx/clang-arm';
import { Cpu as CpuM, Bus as BusM } from '../packages/silinx-cortexm/src/index.js';
import { Cpu, Bus } from '../packages/silinx-cortexa/src/index.js';
import { words } from './cortexa-lib.mjs';

const CODE = 0x200, DATA = 0x800, SIZE = 0x1000;
const FLAGS = ['n', 'z', 'c', 'v', 'q', 'ge'];

/** Both cores with a RAM of 4 KB at 0. */
function cores() {
  const make = (B, C, o) => { const bus = new B(); bus.memory('ram', 0, SIZE); return new C({ bus, ...o }); };
  return { a: make(Bus, Cpu, { pc: CODE | 1, debug: true }), m: make(BusM, CpuM, { core: 'cortex-m4', debug: true }) };
}

/** One instruction `w` run by both from the same state; { a, m }: each { stop } or what it left. */
function both({ a, m }, w, state) {
  const ram = new Uint8Array(SIZE);
  ram.set(state.data, DATA - 256);
  const v = new DataView(ram.buffer);
  if (w > 0xffff) { v.setUint16(CODE, w >>> 16, true); v.setUint16(CODE + 2, w & 0xffff, true); } else v.setUint16(CODE, w, true);
  const result = (cpu, bus, step) => {
    bus.load(0, ram);
    cpu.reset();
    state.r.forEach((x, i) => { cpu.r[i] = x; });
    step();
    const bytes = bus.find(0).bytes;
    return { r: [...cpu.r.slice(0, 15)], bytes };
  };
  const ra = result(a, a.bus, () => {
    a.pc = a.next = CODE;
    FLAGS.forEach((x) => { a.psr[x] = state[x]; });
    a.psr.it = state.it;
    a.log.length = 0; a.said.clear();
    a.step();
  });
  const outA = a.stopped ? { stop: a.stopped.reason } : a.halted ? { stop: 'breakpoint' } : a.psr.mode !== 0x13 || a.log.length || false ? { stop: a.log[0]?.message ?? 'exception' }
    : !a.psr.t ? { stop: 'the ARM state' } : { ...ra, flags: FLAGS.map((x) => a.psr[x]), it: a.psr.it, pc: a.pc, sleeping: a.sleeping };
  let thrown = null;
  const rm = result(m, m.bus, () => {
    m.pc = m.next = CODE;
    m.t = 1;
    m.halted = m.lockup = null;
    FLAGS.forEach((x) => { m[x] = state[x]; });
    m.it = state.it;
    m.log.length = 0; m.said.clear();
    try { m.step(); } catch (e) { thrown = e.message; }
  });
  const outM = thrown || m.halted || m.lockup || m.ipsr || m.log.length ? { stop: thrown ?? m.log[0]?.message ?? 'exception' }
    : { ...rm, flags: FLAGS.map((x) => m[x]), it: m.it, pc: m.pc, sleeping: m.sleeping };
  return { a: outA, m: outM };
}

function stateOf(w) {
  const bits = w(), r = Array.from({ length: 15 }, w);
  // (half of the registers addresses of the data, on a word, so that the loads and stores reach it)
  for (let i = 0; i < 15; i++) if (w() % 4) r[i] = DATA + 4 * (w() % 64);
  r[13] = DATA + 8 * (w() % 16);
  return { r, n: bits & 1, z: (bits >> 1) & 1, c: (bits >> 2) & 1, v: (bits >> 3) & 1, q: (bits >> 4) & 1, ge: (bits >> 5) & 15, it: 0,
    data: Uint8Array.from({ length: 768 }, () => w() & 255) };
}


/** `n` 32-bit encodings over the whole space, but for the coprocessors' and NEON's; their bits that are mostly fixed often so. */
function wide(n, w) {
  const list = [];
  while (list.length < n) {
    let hw1 = 0xe000 | (w() & 0x1fff), hw2 = w() & 0xffff;
    if (hw1 < 0xe800) continue;
    if ((hw1 & 0xec00) === 0xec00) continue;
    if ((hw1 & 0xff10) === 0xf900) continue;
    const k = w() % 8;
    if (k < 3) hw2 |= 0xf000; else if (k === 3) hw2 &= 0x7fff; else if (k === 4) hw2 = (hw2 & ~0x30) | 0xf00; else if (k === 5) hw2 &= 0xf03f;
    if (w() % 3 === 0 && (hw1 & 0xf800) === 0xf000) { hw1 = 0xf380 | (w() & 0x7f); hw2 = (hw2 & 0x2fff) | 0x8000; if (w() & 1) { hw1 |= 15; hw2 &= ~0x2000; } }
    list.push(((hw1 << 16) | hw2) >>> 0);
  }
  return list;
}

/** What LLVM's disassembler says of each word for the Cortex-A9: '' when it knows none. */
async function disassemble(list) {
  let out = '';
  const text = `.syntax unified\n.thumb\n${list.map((w) => `.inst.w 0x${w.toString(16)}`).join('\n')}\n`;
  const quiet = { stdout: () => {}, stderr: () => {} };
  const files = await commands.clang(['--target=thumbv7a-none-eabi', '-mcpu=cortex-a9', '-c', 'x.s', '-o', 'x.o'], { 'x.s': text }, quiet);
  const d = new TextDecoder();
  await commands.objdump(['-d', '--mcpu=cortex-a9', 'x.o'], files, { stdout: (b) => { if (b) out += d.decode(b, { stream: true }); }, stderr: () => {} });
  const lines = out.split('\n').filter((l) => /^ +[0-9a-f]+: /.test(l));
  return lines.map((l) => { const m = /^ +[0-9a-f]+: [0-9a-f ]+\t(.*)$/.exec(l); return !m || /<unknown>/.test(l) ? '' : m[1].replace(/\t/g, ' '); });
}



// what an instruction meets in memory, not its decoding (the Cortex-M4 takes an address that is not aligned)
const MEMORY = /not aligned|no memory or device there/;

/** Each of `list` run by both, one in `every` in an IT block (its last instruction, on a condition that holds); the texts
 *  of `llvm` when given. Returns how many both ran. */
function compare(list, { every, seed, llvm = null, only }) {
  const c = cores(), w = words(seed);
  let ran = 0;
  list.forEach((i, j) => {
    const s = stateOf(w), text = `${i.toString(16)} ${llvm?.[j] ?? ''}`;
    if (j % every === 0) s.it = 0xe8;
    const { a, m } = both(c, i, s), known = llvm ? llvm[j] !== '' : true;
    if (a.stop) {
      if (MEMORY.test(a.stop)) return;
      // refused here alone: the architecture's UNPREDICTABLE, or what the Cortex-M4 or the emulator has not
      if (!m.stop) assert.match(a.stop, /UNPREDICTABLE|^the ARM state$|^undefined instruction: ([SU]DIV|no packing)/, `${text}: ${a.stop}`);
      // LLVM's disassembler knows the instruction: it is not undefined (but for UDF itself)
      if (llvm && known && /^undefined/.test(a.stop)) assert.match(text, /udf/, `${text}: ${a.stop}`);
      if (!known) assert.match(a.stop, /^undefined|UNPREDICTABLE|BXJ|ThumbEE|SMC/, `${text}: ${a.stop}`);
      return;
    }
    // LLVM knows none: a preload hint not allocated, which does nothing
    if (!known) assert.equal(i & 0xfe10f000, 0xf810f000 | 0, text);
    if (m.stop) { assert.match(text, only, `${text}: the Cortex-M4 says ${m.stop}`); return; }
    if (/ (mrs|msr) /.test(text)) return;                // (the status registers are each profile's own)
    ran++;
    for (const x of [a, m]) x.r[13] &= ~3;               // (the Cortex-M4's SP has no low bits)
    assert.deepEqual([a.r, a.flags, a.it, a.pc, a.sleeping], [m.r, m.flags, m.it, m.pc, m.sleeping], text);
    assert.equal(Buffer.compare(Buffer.from(a.bytes), Buffer.from(m.bytes)), 0, `${text}: the memory`);
  });
  return ran;
}

test('#4690 Thumb: every 16-bit encoding, out of an IT block and in one, as the Cortex-M4\'s emulator runs it', () => {
  const all = Array.from({ length: 0xe800 }, (_, i) => i), own = /^b6(5[0-7]|[67][4-7]) /;   // (SETEND LE, CPS of the A bit: the Cortex-M4 has none)
  assert.ok(compare(all, { every: 1e9, seed: 3, only: own }) > 45000);
  // (IT itself cannot be in one; a fourth of the encodings is enough for the block's own rule, the flags left)
  assert.ok(compare(all.filter((i) => i % 4 === 1 && (i & 0xff00) !== 0xbf00), { every: 1, seed: 4, only: own }) > 10000);
});

for (const seed of [4690, 4691]) {
  test(`#4690 Thumb: 32-bit encodings over the whole space, as the Cortex-M4's emulator runs them and as LLVM's disassembler knows them (seed ${seed})`, async () => {
    const list = wide(12000, words(seed)), llvm = await disassemble(list);
    assert.equal(llvm.length, list.length);
    assert.ok(llvm.filter(Boolean).length > 5000);
    // (what the Cortex-M4 has not: the doubleword exclusives, CPS's modes, the Cortex-A's status registers and returns)
    assert.ok(compare(list, { every: 4, seed, llvm, only: / (cps|mrs|msr|subs pc, lr|eret|rfe|srs|ldrexd|strexd)/ }) > 3000);
  });
}

test('#4690 Thumb: what the Cortex-A9 does not have is undefined, as LLVM says of it', async () => {
  const none = [0xfb91f0f2, 0xfbb1f0f2, 0xf7e08000, 0xf3e08020, 0xf3808020];   // SDIV, UDIV, HVC, MRS and MSR of a banked register
  assert.deepEqual((await disassemble(none)).filter(Boolean), []);
  const c = cores();
  for (const w of none) assert.match(both(c, w, stateOf(words(1))).a.stop, /^undefined instruction/, w.toString(16));
});
