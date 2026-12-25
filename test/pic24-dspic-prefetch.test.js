// The dsPIC33 core's data moves around the multiplier (#5506, packages/silinx-pic24/src/dspic/exec.js, agu.js, cpu.js):
// the X and Y prefetches in each form, their registers' old values multiplied; the accumulator write-back; the X and Y
// data spaces; modulo addressing in X and Y, up and down, by words and by bytes; bit-reversed addressing against the
// permutation itself; a FIR filter whose delay line goes round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dsp, getAcc, runTo, SATDW, IF, RND } from './pic24-dspic-lib.mjs';

test('#5506 the prefetches: each form of X (W8, W9) and Y (W10, W11), the word read and the pointer stepped', () => {
  for (const [regs, idx] of [[['w8', 'w9'], 'w9+w12'], [['w10', 'w11'], 'w11+w12']]) {
    for (const r of regs) for (const step of ['', '+=2', '+=4', '+=6', '-=2', '-=4', '-=6']) {
      const { cpu } = dsp(`movsac A, [${r}]${step}, w6`, { [r.toUpperCase()]: 0x1100, 0x1100: 0xbeef, W6: 0 });
      assert.equal(cpu.step(), 1);
      assert.deepEqual([cpu.W(6), cpu.W(+r.slice(1))], [0xbeef, 0x1100 + (step ? Number(step.replace('=', '')) : 0)], `[${r}]${step}`);
    }
    const { cpu } = dsp(`movsac A, [${idx}], w7`, { W9: 0x1100, W11: 0x1100, W12: 0xfffe, 0x10fe: 0x1357 });
    cpu.step();
    assert.deepEqual([cpu.W(7), cpu.W(9), cpu.W(11), cpu.W(12)], [0x1357, 0x1100, 0x1100, 0xfffe], idx);
  }
});

test('#5506 MAC multiplies its registers\' old values, then has the prefetched ones; both prefetches in its one cycle; a pointer written by the instruction before stalls it one', () => {
  const { cpu } = dsp('mac w4*w5, A, [w8]+=2, w4, [w10]+=2, w5', { W4: 3, W5: 5, W8: 0x1000, W10: 0x1200, 0x1000: 7, 0x1200: 11, CORCON: IF, A: 100n });
  assert.equal(cpu.step(), 1);
  assert.deepEqual([getAcc(cpu, 'A'), cpu.W(4), cpu.W(5), cpu.W(8), cpu.W(10)], [115n, 7, 11, 0x1002, 0x1202]);
  const s = dsp(['mov #0x1000, w8', 'movsac A, [w8], w4']).cpu;
  assert.deepEqual([s.step(), s.step()], [1, 2]);
  const never = dsp('movsac A, [w8], w4').cpu;
  never.winit = 1 << 15;
  never.step();
  assert.deepEqual(never.log.map((l) => l.text), ['PC 0x000200: W8 used as an address pointer before it was written: the device resets']);
});

test('#5506 the write-back: the other accumulator, rounded, to W13 or through [W13]+=2; with CLR, MOVSAC and MSC too', () => {
  for (const [line, from] of [['clr A', 'B'], ['movsac B', 'A'], ['mac w4*w5, A', 'B'], ['msc w4*w5, B', 'A']]) {
    const regs = { W4: 0, W5: 0, W13: 0x1300, A: 0x00018000n, B: 0x00018000n, CORCON: 0 };
    const direct = dsp(`${line}, w13`, regs).cpu;
    direct.step();
    assert.equal(direct.W(13), 2, `${line} (${from}'s): a half to the even one`);
    const mem = dsp(`${line}, [w13]+=2`, { ...regs, [from]: 0x12345678n }).cpu;
    mem.step();
    assert.deepEqual([mem.mem[0x1300 >> 1], mem.W(13)], [0x1234, 0x1302], line);
    const sat = dsp(`${line}, w13`, { ...regs, [from]: 0xff00000000n, CORCON: SATDW | RND }).cpu;
    sat.step();
    assert.equal(sat.W(13), 0x8000, 'the write saturation');
  }
});

test('#5506 the X and Y data spaces: a prefetch in the other one reads 0, said once; with none given, no check', () => {
  const regs = { W8: 0x1200, W10: 0x1000, 0x1000: 5, 0x1200: 6 }, line = ['movsac A, [w8], w4, [w10], w5'];
  const { cpu } = dsp([...line, ...line], regs, { ySpace: [0x1200, 0x13ff] });
  cpu.step(); cpu.step();
  assert.deepEqual([cpu.W(4), cpu.W(5), cpu.log.map((l) => l.text)], [0, 0,
    ['an X prefetch at 0x1200, in the Y data space: it reads 0', 'a Y prefetch at 0x1000, outside the Y data space: it reads 0']]);
  const right = dsp(line, { ...regs, W8: 0x1000, W10: 0x1200 }, { ySpace: [0x1200, 0x13ff] }).cpu;
  right.step();
  assert.deepEqual([right.W(4), right.W(5), right.log], [5, 6, []]);
  const none = dsp(line, regs).cpu;
  none.step();
  assert.deepEqual([none.W(4), none.W(5), none.log], [6, 5, []]);
});

test('#5506 modulo addressing in X: every step of any instruction\'s pointer round the buffer, up and down, words and bytes; another pointer straight on', () => {
  const X = { MODCON: 0x8001, XMODSRT: 0x1100, XMODEND: 0x1113 };   // ten words by W1
  for (const [line, step] of [['mov [w1++], w0', 2], ['mov [w1--], w0', -2], ['mov w0, [++w1]', 2], ['mov w0, [--w1]', -2], ['mov.b [w1++], w0', 1], ['mov.b w0, [w1--]', -1], ['add w2, [w1++], w3', 2]]) {
    const { cpu } = dsp(line, { ...X, W1: 0x1106 });
    let at = 6;
    for (let i = 0; i < 45; i++) { cpu.pc = 0x200; cpu.step(); at = (at + step + 20) % 20; assert.equal(cpu.W(1), 0x1100 + at, `${line} ${i}`); }
    const other = dsp(line.replace(/w1/g, 'w5'), { ...X, W5: 0x1100 }).cpu;
    other.step();
    assert.equal(other.W(5), 0x1100 + step);
  }
  // [Wn + Wb]: the address round it, the pointer as it was
  const { cpu } = dsp('mov [w1+w2], w3', { ...X, W1: 0x1110, W2: 6, 0x1102: 0x55aa });
  cpu.step();
  assert.deepEqual([cpu.W(3), cpu.W(1)], [0x55aa, 0x1110]);
  // off again
  const off = dsp(['clr MODCON', 'nop', 'mov [w1++], w0'], { ...X, W1: 0x1112 }).cpu;
  for (let i = 0; i < 3; i++) off.step();
  assert.deepEqual([off.W(1), off.agu], [0x1114, null]);
});

test('#5506 modulo addressing in Y: W10 or W11 in a prefetch, by 2, 4 and 6; no other instruction\'s', () => {
  for (const step of [2, 4, 6, -2, -4, -6]) {
    const { cpu } = dsp(`movsac A, [w10]${step > 0 ? '+' : '-'}=${Math.abs(step)}, w4`, { MODCON: 0x40af, YMODSRT: 0x1200, YMODEND: 0x1217, W10: 0x1200 });
    let at = 0;
    for (let i = 0; i < 30; i++) { cpu.pc = 0x200; cpu.step(); at = (at + step + 24) % 24; assert.equal(cpu.W(10), 0x1200 + at); }
  }
  const { cpu } = dsp('mov [w10++], w4', { MODCON: 0x40af, YMODSRT: 0x1200, YMODEND: 0x1217, W10: 0x1216 });
  cpu.step();
  assert.equal(cpu.W(10), 0x1218);
});

test('#5506 bit-reversed addressing: a word\'s writes by [Wn++] and [++Wn] in the reversed order, for buffers of 4 to 1024 words; a read, a byte and the other modes as ever', () => {
  for (const bits of [2, 3, 5, 8, 10]) {
    const n = 1 << bits, rev = (i) => { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); return r; };
    const regs = { MODCON: 0x0100 | 0x00ff, XBREV: 0x8000 | (n / 2), W1: 0x1800, W2: 0 };
    const { cpu } = dsp('mov w2, [w1++]', regs);
    for (let i = 0; i < n; i++) { cpu.mem[2] = i; cpu.pc = 0x200; cpu.step(); }
    assert.deepEqual(Array.from({ length: n }, (_, i) => cpu.mem[(0x1800 >> 1) + rev(i)]), Array.from({ length: n }, (_, i) => i));
    assert.equal(cpu.W(1), 0x1800, 'back to the start');
    const pre = dsp('mov w2, [++w1]', regs).cpu;
    pre.step();
    assert.equal(pre.W(1), 0x1800 + 2 * rev(1));
    for (const [line, w1] of [['mov [w1++], w2', 0x1802], ['mov.b w2, [w1++]', 0x1801], ['mov w2, [w1--]', 0x17fe], ['mov w2, [w1]', 0x1800]]) {
      const { cpu: c } = dsp(line, regs);
      c.step();
      assert.equal(c.W(1), w1, line);
    }
  }
});

test('#5506 a FIR filter, its delay line round a modulo buffer in Y: the convolution sample by sample', () => {
  const h = [1000, -2000, 3000, 4000, -500, 250, 125, -60], x = Array.from({ length: 40 }, (_, i) => Math.round(9000 * Math.sin(i * 0.7)) + (i % 3) * 700);
  const mem = Object.fromEntries(h.map((v, i) => [0x1000 + 2 * i, v & 0xffff]));
  // (a sample over the oldest one, then the coefficients against the line backwards, once round it)
  const { cpu, end } = dsp(['mov w0, [w10]', 'mov #0x1000, w8', 'clr A, [w8]+=2, w4, [w10]-=2, w5', 'repeat #6', 'mac w4*w5, A, [w8]+=2, w4, [w10]-=2, w5', 'mac w4*w5, A', 'add w10, #0, w10', 'sac.r A, w1'],
    { ...mem, W10: 0x1200, MODCON: 0x40af, YMODSRT: 0x1200, YMODEND: 0x120f, CORCON: SATDW });
  x.forEach((v, i) => {
    cpu.mem[0] = v & 0xffff; cpu.pc = 0x200;
    runTo(cpu, end);
    let sum = 0n;
    h.forEach((c, k) => { if (i >= k) sum += 2n * BigInt(c) * BigInt(x[i - k]); });
    assert.equal(getAcc(cpu, 'A'), BigInt.asUintN(40, sum), `sample ${i}`);
    // (eight steps back: the same place; the next sample one on)
    cpu.mem[10] = cpu.mem[10] === 0x120e ? 0x1200 : cpu.mem[10] + 2;
  });
  assert.deepEqual(cpu.log, []);
});
