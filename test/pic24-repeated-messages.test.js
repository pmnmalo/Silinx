// silinx-pic24 - a trap or a reset that the program repeats (#11038, packages/silinx-pic24/src/cpu.js's sayRepeated), a
// PIC24's and a dsPIC33's: said the first time, then the 10th, the 100th… with its count; two different ones apart; after a
// restore too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuWith } from './pic24-lib.mjs';
import { dsp } from './pic24-dspic-lib.mjs';

const texts = (cpu) => cpu.log.map((l) => `${l.kind}: ${l.text}`);
const times = (cpu, n) => { for (let i = 0; i < n; i++) { cpu.pc = 0x200; cpu.trapReq = 0; cpu.step(); } };
const HELP = "Set DSWPAG to the variable's page first (1 for the RAM above 0x7FFF; in C, see the guide: Processor boards, C variables above 0x7FFF)";

test('#11038 a trap repeated 1000 times: 4 lines, the first with what to do, the others with their count; the address walking on is the same trap', () => {
  const { cpu } = cpuWith(['mov w2, [w1++]'], { eds0: true });
  cpu.mem[1] = 0x8000;
  times(cpu, 1000);
  assert.deepEqual(texts(cpu), [
    `warning: PC 0x000200: a write at 0x8000, above 0x7FFF, with DSWPAG 0: address error trap. ${HELP}`,
    'warning: PC 0x000200: a write at 0x8012, above 0x7FFF, with DSWPAG 0: address error trap (10 times so far)',
    'warning: PC 0x000200: a write at 0x80C6, above 0x7FFF, with DSWPAG 0: address error trap (100 times so far)',
    'warning: PC 0x000200: a write at 0x87CE, above 0x7FFF, with DSWPAG 0: address error trap (1000 times so far)',
  ]);
});

test('#11038 a trap and the reset after it: each said once and counted apart, whatever the resets', () => {
  // (the address error's handler is BREAK, which resets: as a C program whose start-up traps)
  const program = new Array(0x210 >> 1).fill(0xda4000);
  [program[0], program[1]] = [0x040200, 0];
  for (let a = 4; a < 0x200; a += 2) program[a >> 1] = 0x000208;
  const { cpu } = cpuWith(['mov #0x8200, w1', 'mov w1, [w1]'], { eds0: true, program });
  for (let i = 0; i < 2000 && cpu.log.length < 4; i++) cpu.step();
  const T = 'PC 0x000202: a write at 0x8200, above 0x7FFF, with DSWPAG 0: address error trap', B = 'PC 0x000208: BREAK with no debugger attached: the device resets';
  assert.deepEqual(texts(cpu), [`warning: ${T}. ${HELP}`, `warning: ${B}`, `warning: ${T} (10 times so far)`, `warning: ${B} (10 times so far)`]);
});

test('#11038 two different traps, at one place and at two: neither hides the other', () => {
  const { cpu } = cpuWith(['mov w2, [w1]', 'mov [w1], w2'], { eds0: true });
  const at = (pc, w1) => { cpu.mem[1] = w1; cpu.pc = pc; cpu.trapReq = 0; cpu.step(); };
  for (let i = 0; i < 3; i++) { at(0x200, 0x8000); at(0x200, 0x0901); at(0x202, 0x8000); at(0x202, 0x0901); }
  assert.deepEqual(texts(cpu), [
    `warning: PC 0x000200: a write at 0x8000, above 0x7FFF, with DSWPAG 0: address error trap. ${HELP}`,
    'warning: PC 0x000200: a word write at the odd address 0x0901: address error trap',
    `warning: PC 0x000202: a read at 0x8000, above 0x7FFF, with DSRPAG 0: address error trap. ${HELP.replace('DSWPAG', 'DSRPAG')}`,
    'warning: PC 0x000202: a word read at the odd address 0x0901: address error trap',
  ]);
});

test('#11038 a state restored: its count too, and no line said a second time', () => {
  const { cpu } = cpuWith(['mov w2, [w1]'], { eds0: true });
  cpu.mem[1] = 0x8000;
  times(cpu, 5);
  const s = cpu.save();
  times(cpu, 5);
  assert.equal(cpu.log.length, 2, 'the 1st and the 10th');
  cpu.restore(s);
  times(cpu, 5);
  assert.equal(cpu.log.length, 2, 'the 10th again: said already');
  times(cpu, 90);
  assert.match(cpu.log.at(-1).text, /\(100 times so far\)$/);
});

test('#11038 a dsPIC33\'s the same, its help without the guide\'s page on the PIC24', () => {
  const { cpu } = dsp(['mov w2, [w1]'], { W1: 0x9000, 0x34: 0 });
  times(cpu, 10);
  const T = 'warning: PC 0x000200: a write at 0x9000, above 0x7FFF, with DSWPAG 0: address error trap';
  assert.deepEqual(texts(cpu), [`${T}. Set DSWPAG to the variable's page first (1 for the RAM above 0x7FFF)`, `${T} (10 times so far)`]);
});
