// The dsPIC33 core's DO loop and CPU registers (#5506, packages/silinx-pic24/src/dspic/cpu.js): DO #lit15 and DO Wn (count + 1
// times, 2 cycles then none), its registers, its nesting, EDT, an interrupt and a REPEAT in it; the branches on the
// accumulators' flags; SR's and CORCON's bits as a program writes them; the state saved and restored; the PIC24 without any of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dsp, getAcc, runTo, REG } from './pic24-dspic-lib.mjs';
import { CPU } from '../packages/silinx-pic24/src/index.js';
import { implemented } from '../packages/silinx-pic24/src/decode.js';

const r = (cpu, k) => cpu.mem[REG[k] >> 1];

test('#5506 DO: its body count + 1 times, 2 cycles to enter and none to go round; DCOUNT, DOSTART, DOEND, DA and DL meanwhile', () => {
  for (const [head, regs, n] of [['do #9, e', {}, 10], ['do #0, e', {}, 1], ['do w3, e', { W3: 299 }, 300], ['do w3, e', { W3: 0 }, 1], ['do #0x4001, e', {}, 0x4002]]) {
    const { cpu, end } = dsp([head, 'inc w0, w0', 'nop', 'e: inc2 w1, w1'], { W0: 0, W1: 0, ...regs });
    assert.equal(cpu.step(), 2);
    assert.deepEqual([r(cpu, 'DCOUNT'), r(cpu, 'DOSTARTL'), r(cpu, 'DOENDL'), cpu.sr & 0x200, r(cpu, 'CORCON') & 0x700], [n - 1, 0x204, 0x208, 0x200, 0x100]);
    const c0 = cpu.cycles;
    runTo(cpu, end);
    assert.deepEqual([cpu.W(0), cpu.W(1), cpu.cycles - c0, cpu.sr & 0x200, r(cpu, 'CORCON') & 0x700], [n, (2 * n) & 0xffff, 3 * n, 0, 0], head);
  }
});

test('#5506 DO nested four deep: each its count, its registers back when the inner one ends', () => {
  const { cpu, end, labels } = dsp(['do #1, a', 'do #2, b', 'do #3, c', 'do #4, d', 'inc w0, w0', 'nop', 'd: nop', 'inc w1, w1', 'c: nop', 'inc w2, w2', 'b: nop', 'inc w3, w3', 'a: nop'], { W0: 0, W1: 0, W2: 0, W3: 0 });
  let deepest = 0;
  while (cpu.pc !== end) {
    deepest = Math.max(deepest, (r(cpu, 'CORCON') >> 8) & 7);
    cpu.step();
    if (cpu.pc === labels.c) assert.deepEqual([(r(cpu, 'CORCON') >> 8) & 7, r(cpu, 'DOENDL')], [3, labels.c]);
  }
  assert.deepEqual([cpu.W(0), cpu.W(1), cpu.W(2), cpu.W(3), deepest, cpu.sr & 0x200, cpu.log], [120, 24, 6, 2, 4, 0, []]);
});

test('#5506 a fifth DO in four: the loops as they were, a software trap, DOOVR in INTCON3', () => {
  const { cpu } = dsp(['do #1, a', 'do #1, a', 'do #1, a', 'do #1, a', 'do #1, a', 'nop', 'nop', 'a: nop']);
  for (let i = 0; i < 4; i++) cpu.step();
  const before = [r(cpu, 'DCOUNT'), r(cpu, 'DOSTARTL'), r(cpu, 'CORCON')];
  cpu.step();
  assert.deepEqual([r(cpu, 'DCOUNT'), r(cpu, 'DOSTARTL'), r(cpu, 'CORCON')], before);
  assert.deepEqual([cpu.trapReq, cpu.mem[0x84 >> 1], cpu.log.map((l) => l.text)], [1 << 6, 0x10, ['PC 0x000210: a DO loop in 4 others: general software error trap']]);
});

test('#5506 EDT ends the loop at the end of the iteration it is set in; it reads 0', () => {
  const { cpu, end } = dsp(['do #99, e', 'inc w0, w0', 'cp w0, #7', 'bra nz, s', 'bset CORCON, #11', 's: nop', 'nop', 'e: inc w1, w1'], { W0: 0, W1: 0 });
  runTo(cpu, end);
  assert.deepEqual([cpu.W(0), cpu.W(1), r(cpu, 'CORCON') & 0x0f00, cpu.sr & 0x200], [7, 7, 0, 0]);
});

// DS70359 2.9.2, Early Termination: from the last two instructions, one more iteration
test('#11051 EDT set by the loop\'s last instruction or the last but one: one more turn, then out; none past its count; an outer loop\'s kept through an inner one', () => {
  const NOPS = ['nop', 'nop', 'nop', 'nop'];
  for (const [count, at, turns] of [[4, 0, 1], [4, 1, 1], [4, 2, 2], [4, 3, 2], [0, 2, 1], [0, 3, 1], [1, 3, 2]]) {
    const body = NOPS.map((n, i) => (i === at ? 'bset CORCON, #11' : n));
    const { cpu, end } = dsp([`do #${count}, e`, 'inc w0, w0', ...body.slice(0, 3), `e: ${body[3]}`], { W0: 0 });
    runTo(cpu, end);
    assert.deepEqual([cpu.W(0), r(cpu, 'CORCON') & 0x0f00, cpu.sr & 0x200, cpu.log], [turns, 0, 0, []], `DO #${count}, EDT by instruction ${at} of 0-3`);
  }
  // the outer loop's EDT set by its last instruction, in its first turn: the inner loop of the second keeps its own count
  const { cpu, end } = dsp(['do #4, a', 'inc w0, w0', 'do #2, b', 'inc w1, w1', 'b: nop', 'nop', 'a: bset CORCON, #11'], { W0: 0, W1: 0 });
  runTo(cpu, end);
  assert.deepEqual([cpu.W(0), cpu.W(1)], [2, 6]);
});

test('#5506 DCOUNT and DOEND written in a loop: the iterations left and its last instruction; DOSTART read-only', () => {
  const { cpu, end } = dsp(['do #99, e', 'mov w1, DCOUNT', 'mov w2, DOSTARTL', 'inc w0, w0', 'e: nop'], { W0: 0, W1: 0, W2: 0x300 });
  runTo(cpu, end);
  assert.deepEqual([cpu.W(0), cpu.pc], [1, end]);
  const p = dsp(['do #2, e', 'mov w1, DOENDL', 'nop', 'nop', 'inc w0, w0', 'e: nop', 'inc w3, w3', 'nop'], { W0: 0, W1: 0x20f, W3: 0 }), c = p.cpu;
  c.step(); c.step();
  assert.equal(r(c, 'DOENDL'), 0x20e);
  runTo(c, p.end);
  assert.deepEqual([c.W(0), c.W(3)], [3, 3]);
});

test('#5506 a REPEAT\'s target and a MAC as the loop\'s last instruction; an interrupt at any of its instructions changes no count', () => {
  const { cpu, end } = dsp(['do #4, e', 'nop', 'repeat #2', 'e: inc w0, w0'], { W0: 0 });
  runTo(cpu, end);
  assert.equal(cpu.W(0), 15);
  for (let at = 1; at < 34; at++) {
    const p = dsp(['do #9, e', 'inc w0, w0', 'nop', 'e: inc w1, w1', 'end: bra end', 'isr: bclr 0x0800, #0', 'inc w2, w2', 'retfie'], { W0: 0, W1: 0, W2: 0, W15: 0x1800 });
    const c = p.cpu;
    c.prog[(0x14 + 2 * 3) >> 1] = p.labels.isr;
    c.mem[0x82 >> 1] = 0x8000; c.mem[0x98 >> 1] = 8; c.mem[0xa8 >> 1] = 0x4444;
    for (let i = 0; c.pc !== p.labels.end || c.cycles < 60; i++) {
      if (i === at) c.raise(3);
      c.step();
      if (c.pc === p.labels.isr) c.raise(3, false);
    }
    assert.deepEqual([c.W(0), c.W(1), c.W(2), c.sr & 0x200], [10, 10, 1, 0], `at step ${at}`);
  }
});

test('#5506 BRA OA, OB, SA, SB: taken on its flag alone, 4 cycles; else 1', () => {
  for (const [f, bit] of Object.entries({ oa: 0x8000, ob: 0x4000, sa: 0x2000, sb: 0x1000 })) for (const sr of [0, 0x8800, 0x4800, 0x2400, 0x1400]) {
    const { cpu } = dsp(`bra ${f}, 0x300`, { SR: 0 });
    cpu.sr = sr;
    assert.deepEqual([cpu.step(), cpu.pc], sr & bit ? [4, 0x300] : [1, 0x202], `${f} ${sr.toString(16)}`);
  }
});

test('#5506 SR written by a program: DA and RA kept; clearing SAB clears SA and SB, clearing OAB OA and OB; the two always their flags\' sum', () => {
  const write = (from, v) => { const { cpu } = dsp('mov w1, SR', { W1: v }); cpu.sr = from; cpu.mem[0x42 >> 1] |= from & 0x210; cpu.step(); return cpu.sr; };
  assert.equal(write(0x3400, 0x3000), 0x0000, 'SAB cleared');
  assert.equal(write(0xc800, 0xc000), 0x0000, 'OAB cleared');
  assert.equal(write(0x3400, 0x1400), 0x1400, 'SA alone cleared');
  assert.equal(write(0, 0x0c00), 0x0000, 'neither set by itself');
  assert.equal(write(0x0000, 0x0210), 0x0000, 'DA and RA read-only');
});

test('#5506 CORCON and the accumulators at a reset and as written: SATDW on, DL and SFA read-only, ACCxU\'s sign', () => {
  const { cpu } = dsp(['mov w1, CORCON', 'mov w2, ACCAU'], { W1: 0xffff, W2: 0x0080 });
  assert.equal(r(cpu, 'CORCON'), 0x0020);
  cpu.step(); cpu.step();
  assert.deepEqual([r(cpu, 'CORCON'), r(cpu, 'ACCAU'), getAcc(cpu, 'A')], [0xb0f3, 0xff80, 0x8000000000n]);
  cpu.reset('MCLR');
  assert.deepEqual([r(cpu, 'CORCON'), cpu.sr, cpu.agu, cpu.doStack], [0x0020, 0, null, []]);
});

test('#5506 the state saved in a nested loop with modulo addressing on, and restored: the same end', () => {
  const p = () => dsp(['do #3, a', 'do #4, b', 'mac w4*w5, A, [w8]+=2, w4', 'nop', 'b: nop', 'inc w0, w0', 'a: nop'], { W0: 0, W4: 3, W5: 9, W8: 0x1100, MODCON: 0x80f8, XMODSRT: 0x1100, XMODEND: 0x1105, 0x1100: 7, 0x1102: 11, 0x1104: 13 });
  const a = p(), b = p();
  for (let i = 0; i < 17; i++) a.cpu.step();
  const s = a.cpu.save();
  runTo(a.cpu, a.end);
  b.cpu.restore(s);
  runTo(b.cpu, b.end);
  assert.deepEqual([b.cpu.W(0), getAcc(b.cpu, 'A'), b.cpu.W(8), b.cpu.cycles], [4, getAcc(a.cpu, 'A'), a.cpu.W(8), a.cpu.cycles]);
});

test('#5506 the PIC24 as it was: the DSP instructions and DO illegal on it, its addressing with nothing of the dsPIC\'s', () => {
  for (const op of [0x080009, 0xc00112, 0xf00111, 0xc30112, 0xca0001, 0xcc0001, 0xc80041, 0xcb0000, 0xd92005, 0x0c0010]) {
    assert.equal(implemented(op >>> 16), false);
    const cpu = new CPU([op]);
    cpu.step();
    assert.deepEqual([cpu.resetCause, 'agu' in cpu], [`illegal instruction 0x${op.toString(16).toUpperCase().padStart(6, '0')}`, false]);
  }
});
