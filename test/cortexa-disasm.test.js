// The Cortex-A9 emulator's disassembler (#4690: packages/silinx-cortexa/src/disasm.js, disasm-thumb.js) against LLVM's, an
// independent one: the same text for every 16-bit Thumb encoding and for words over the whole A32 and 32-bit Thumb spaces, in
// IT blocks too; the addresses a branch and a literal's load name. Where the two differ in what they know, the engine is
// asked: what has no text here does not run there (a coprocessor's, a floating-point or NEON one, an encoding whose fixed
// bits are wrong), and what LLVM does not know does nothing or does not run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '@silinx/clang-arm';
import { Bus, Cpu, disassemble, itAfter } from '../packages/silinx-cortexa/src/index.js';
import { words } from './cortexa-lib.mjs';

/** LLVM's lines of the words: { at, text }, null for an instruction it does not know. */
async function llvm(list, thumb) {
  const quiet = { stdout: () => {}, stderr: () => {} }, d = new TextDecoder();
  const src = `.syntax unified\n${thumb ? '.thumb' : '.arm'}\n${list.map((w) => `.inst${thumb ? (w > 0xffff ? '.w' : '.n') : ''} ${w}`).join('\n')}\n`;
  const files = await commands.clang(['--target=armv7a-none-eabi', '-mcpu=cortex-a9', '-c', 'x.s', '-o', 'x.o'], { 'x.s': src }, quiet);
  let out = '';
  await commands.objdump(['-d', '--mcpu=cortex-a9', 'x.o'], files, { ...quiet, stdout: (b) => { if (b) out += d.decode(b, { stream: true }); } });
  return out.split('\n').filter((l) => /^\s*[0-9a-f]+: /.test(l)).map((l) => { const [a, ...t] = l.split('\t'); return { at: parseInt(a, 16), text: plain(t.join(' ')) }; });
}

// a text with each number as its 32 bits and none of the comments: the two write a number each its own way, the CPSR's
// flags have two names, and LLVM calls two UDFs traps
function plain(t) {
  if (/<unknown>/.test(t)) return null;
  return t.replace(/\s*@.*$/, '').replace(/\s*<\.text[^>]*>/, '').replace(/\s+/g, ' ').toLowerCase().trim()
    .replace(/apsr_nzcvqg/, 'cpsr_fs').replace(/apsr_nzcvq/, 'cpsr_f').replace(/apsr_g/, 'cpsr_s').replace(/\bapsr\b/, 'cpsr')
    .replace(/^__brkdiv0$/, 'udf #249').replace(/^trap$/, 'udf #254')
    .replace(/#(-?)(0x[0-9a-f]+|\d+)/g, (_, s, n) => `#${Number(n) ? (s ? 2 ** 32 - Number(n) : Number(n)) : `${s}0`}`)
    .replace('[pc, #0]', '[pc]');
}

/** Why the engine does not run the word, '' when it does. */
function refused(w, thumb) {
  const bus = new Bus(), cpu = new Cpu({ bus, pc: 0x4000, debug: true });
  bus.memory('m', 0, 65536);
  const h = thumb && w > 0xffff ? ((w >>> 16) | (w << 16)) >>> 0 : w;
  bus.load(0x4000, [h & 255, (h >>> 8) & 255, (h >>> 16) & 255, h >>> 24]);
  for (let k = 0; k < 15; k++) cpu.r[k] = 0x2000 + 0x100 * k;
  cpu.cp15.sctlr |= 1 << 10;   // (SWP enabled)
  if (thumb) cpu.psr.t = 1;
  else for (let k = 0; k < 16 && w >>> 28 < 14; k++) { Object.assign(cpu.psr, { n: k >> 3, z: (k >> 2) & 1, c: (k >> 1) & 1, v: k & 1 }); if (cpu.holds(w >>> 28)) break; }
  cpu.step();
  return cpu.stopped?.reason ?? cpu.log[0]?.message ?? '';
}
const NO_TEXT = /UNPREDICTABLE|VFP|NEON|CP14|has no CDP|unconditional coprocessor|coprocessor \d+, which/;

/** Each word's two texts, equal; how many had one. */
function compare(list, lines, thumb) {
  assert.equal(lines.length, list.length);
  let same = 0;
  list.forEach((w, i) => {
    const { at, text: theirs } = lines[i], ours = disassemble(w, { pc: at, thumb }), mine = ours && plain(ours.text);
    if (mine === theirs) { if (mine) same++; return; }
    // (a preload hint of a halfword's literal, not allocated: nothing done, and no text here)
    if (thumb && !mine && (w & 0xff5ff000) >>> 0 === 0xf81ff000 && w & (1 << 21)) return;
    const said = `${w.toString(16)}: LLVM's ${theirs}, ours ${ours?.text}: ${refused(w, thumb)}`;
    if (mine) assert.equal(theirs, null, said);
    assert.match(refused(w, thumb), NO_TEXT, said);
  });
  return same;
}

for (const seed of [4690, 4691]) {
  test(`#4690 A32: words over the whole space as LLVM's disassembler says them (seed ${seed})`, async () => {
    const g = words(seed), list = [];
    // (the fields that must be 0 or 1 often are: bits 19:16, 15:12, 11:8)
    for (let i = 0; i < 30000; i++) {
      let w = ((g() << 16) | (g() & 0xffff)) >>> 0;
      if (i % 8 < 6) w = (w & 0x0fffffff) | 0xe0000000; else if (i % 8 === 7) w |= 0xf0000000;
      for (const [k, bits] of [[3, 0xf00], [5, 0xf0000], [11, 0xf000]]) { if (i % k === 1) w |= bits; if (i % (k + 14) === 2) w &= ~bits; }
      list.push(w >>> 0);
    }
    assert.ok(compare(list, await llvm(list, false), false) > 15000);
  });
}

test('#4690 Thumb: every 16-bit encoding as LLVM\'s disassembler says it', async () => {
  const list = Array.from({ length: 0xe800 }, (_, i) => i).filter((i) => (i & 0xff00) !== 0xbf00 || !(i & 15));   // (IT below)
  assert.ok(compare(list, await llvm(list, true), true) > 58000);
});

test('#4690 Thumb: 32-bit encodings over the whole space as LLVM\'s disassembler says them', async () => {
  const g = words(4692), list = [];
  while (list.length < 30000) {
    let a = 0xe800 | (g() & 0x1fff), b = g() & 0xffff;
    if ((a & 0xef00) >= 0xee00 && list.length % 8) continue;
    const k = g() % 8;
    if (k === 1) b |= 0xf000; if (k === 2) b |= 0xf00; if (k === 3) a |= 15; if (k === 4) b = 0xf000 | (b & 0xff); if (k === 5) b = (b & 0xfff) | 0xf00;
    if (k === 7 && (a & 0xff80) === 0xfa80) a = (a & ~15) | (b & 15);
    if (g() % 3 === 0 && (a & 0xf800) === 0xf000) { a = 0xf380 | (g() & 0x7f); b = (b & 0x2fff) | 0x8000; if (g() & 1) { a |= 15; b &= ~0x2000; } }
    list.push(((a << 16) | b) >>> 0);
  }
  assert.ok(compare(list, await llvm(list, true), true) > 5000);
});

test('#4690 Thumb: IT blocks of every condition and length, their instructions with its conditions, those after with none', async () => {
  // MOV, ADDS, LSLS, LDR, a 32-bit ADD, NOP, MULS, EXTENDS, then two out of any block
  const body = [0x2005, 0x1888, 0x0048, 0x6848, 0xf1010001, 0xbf00, 0x4348, 0xb208], list = [];
  for (let n = 0xbf01; n < 0xbff0; n++) if (n & 15 && (n >>> 4 !== 0xbfe || !(n & (n - 1) & 15))) list.push(n, ...Array.from({ length: 4 }, (_, k) => body[(n + k) % 8]), 0x2005, 0x1888);
  const lines = await llvm(list, true);
  let it = 0, blocks = 0;
  list.forEach((w, i) => {
    assert.equal(plain(disassemble(w, { pc: lines[i].at, thumb: true, it }).text), lines[i].text, `${i}: ${w.toString(16)}`);
    if (it) blocks++;
    it = itAfter(w, it);
  });
  assert.ok(blocks > 500);
  for (const w of [0xbff8, 0xbfe6]) assert.equal(disassemble(w, { thumb: true }), null);   // (no such block)
});

test('#4690 a text and the address it names; what is not known is null', () => {
  const at = (w, o) => disassemble(w, o);
  assert.deepEqual(at(0xeafffffe, { pc: 0x100 }), { text: 'b 0x100', to: 0x100 });
  assert.deepEqual(at(0x0b000002, { pc: 0x100 }), { text: 'bleq 0x110', to: 0x110 });
  assert.deepEqual(at(0xe59f0010, { pc: 0x100 }), { text: 'ldr r0, [pc, #16]', to: 0x118 });
  assert.deepEqual(at(0xe51f0004, { pc: 0x100 }), { text: 'ldr r0, [pc, #-4]', to: 0x104 });
  assert.deepEqual(at(0x4801, { pc: 0x102, thumb: true }), { text: 'ldr r0, [pc, #4]', to: 0x108 });
  assert.deepEqual(at(0xf000e800, { pc: 0x102, thumb: true }), { text: 'blx 0x104', to: 0x104 });
  assert.deepEqual(at(0xe3a004ff), { text: 'mov r0, #0xff000000', to: null });
  assert.deepEqual(at(0xe28f0f01), { text: 'add r0, pc, #1, #30', to: null });   // (its rotation not the least)
  assert.deepEqual(at(0xe92d4010), { text: 'push {r4, lr}', to: null });
  for (const [w, thumb] of [[0xed900b00, false], [0xe0012096, false], [0xf2811023, false], [0xfb91f0f2, true], [0xba80, true]]) assert.equal(at(w, { thumb }), null, w.toString(16));
});
