// The dsPIC33 core's DSP arithmetic (#5506, packages/silinx-pic24/src/dspic/acc.js, exec.js) against a reference of its
// own in BigInt (pic24-dspic-lib.mjs): MAC, MPY, MPY.N, MSC, the squares, ED and EDAC, ADD, SUB, NEG, LAC, SFTAC on both
// accumulators, in every mode of CORCON (signed, unsigned; fractions, integers; no saturation, 1.31, 9.31), their 40
// bits and SR's six flags, at the edges and on random values; SAC and SAC.R with both roundings and the write
// saturation; the traps of an overflow and of a shift out of range; DIVF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dsp, getAcc, show, refProduct, refPut, refStore, randoms, WORDS, ACCS, signed40, INTCON1, SATA, SATB, SATDW, ACCSAT, RND, IF, UNSIGNED, MIXED } from './pic24-dspic-lib.mjs';

const MODES = [];
for (const sat of [0, SATA | SATB, SATA | SATB | ACCSAT, ACCSAT, SATA, SATB]) for (const f of [0, IF]) for (const us of [0, UNSIGNED, MIXED]) MODES.push(sat | f | us);
const hex4 = (v) => v.toString(16).padStart(4, '0');

// one instruction on a CPU used again: its accumulators and flags compared with the reference's
function checker(line) {
  const { cpu } = dsp(line), bad = [];
  return {
    cpu, bad,
    run(regs, cor, a, b, sr, want, n) {
      for (const [k, v] of Object.entries(regs)) cpu.mem[+k.slice(1)] = v;
      cpu.wr(0x44, cor, 0);
      for (const [at, v] of [[0x22, a], [0x28, b]]) { cpu.wr(at, Number(v & 0xffffn), 0); cpu.wr(at + 2, Number((v >> 16n) & 0xffffn), 0); cpu.wr(at + 4, Number(v >> 32n), 0); }
      cpu.sr = sr;
      cpu.pc = 0x200;
      const cycles = cpu.step(), got = getAcc(cpu, n), other = getAcc(cpu, n === 'A' ? 'B' : 'A');
      if (got !== want.bits || cpu.sr !== want.sr || cycles !== 1 || other !== (n === 'A' ? b : a))
        bad.push(`${line} CORCON ${hex4(cor)} ${JSON.stringify(regs)} A ${show(a)} B ${show(b)} SR ${hex4(sr)}: ${show(got)} SR ${hex4(cpu.sr)}, not ${show(want.bits)} SR ${hex4(want.sr)}`);
    },
  };
}
// SR's values before: none of its flags, the saturations kept, an overflow to be replaced
const SRS = [0x0000, 0x2400, 0x1400, 0xc800, 0x010f];

test('#5506 MAC, MSC, MPY, MPY.N on every pair of registers: the accumulator\'s 40 bits and SR in every mode, at the edges and at random', () => {
  const rnd = randoms(1);
  for (const [m, n] of [[4, 5], [4, 6], [4, 7], [5, 6], [5, 7], [6, 7], [4, 4], [5, 5], [6, 6], [7, 7]]) for (const op of ['mac', 'msc', 'mpy', 'mpy.n']) for (const to of ['A', 'B']) {
    if (m === n && (op === 'msc' || op === 'mpy.n')) continue;
    const c = checker(`${op} w${m}*w${n}, ${to}`);
    for (const cor of MODES) for (let i = 0; i < 60; i++) {
      const edge = i < 40, x = edge ? WORDS[rnd(WORDS.length)] : rnd(65536), y = m === n ? x : edge ? WORDS[rnd(WORDS.length)] : rnd(65536);
      const a = ACCS[rnd(ACCS.length)], b = ACCS[rnd(ACCS.length)], sr = SRS[i % SRS.length], p = refProduct(x, y, cor, m, n);
      const old = signed40(to === 'A' ? a : b), exact = op === 'mac' ? old + p : op === 'msc' ? old - p : op === 'mpy' ? p : -p;
      c.run({ [`W${m}`]: x, [`W${n}`]: y }, cor, a, b, sr, refPut(exact, to, cor, sr), to);
    }
    assert.deepEqual(c.bad.slice(0, 5), []);
  }
});

test('#5506 ADD, SUB, NEG on the accumulators: every pair of edges, in every saturation mode', () => {
  for (const [op, f] of [['add', (x, y) => x + y], ['sub', (x, y) => x - y], ['neg', (x) => -x]]) for (const to of ['A', 'B']) {
    const c = checker(`${op} ${to}`);
    for (const cor of MODES.filter((v) => !(v & (IF | UNSIGNED | MIXED)))) for (const a of ACCS) for (const b of ACCS) {
      const [x, y] = to === 'A' ? [a, b] : [b, a];
      c.run({}, cor, a, b, 0x2400, refPut(f(signed40(x), signed40(y)), to, cor, 0x2400), to);
    }
    assert.deepEqual(c.bad.slice(0, 5), []);
  }
});

test('#5506 LAC and ADD Ws, #Slit4: the word at bits 31:16, each shift, in every saturation mode', () => {
  for (let k = -8; k < 8; k++) for (const op of ['lac', 'add']) for (const to of ['A', 'B']) {
    const c = checker(`${op} w3, #${k}, ${to}`);
    for (const cor of MODES.filter((v) => !(v & (IF | UNSIGNED | MIXED)))) for (const w of WORDS) for (const a of [0n, 0x7fffffffn, 0x8000000000n, 0x7fffffffffn, 0xffffffffffn]) {
      const v = BigInt.asIntN(16, BigInt(w)) << 16n, s = k >= 0 ? v >> BigInt(k) : v << BigInt(-k);
      c.run({ W3: w }, cor, a, a, 0, refPut(op === 'lac' ? s : signed40(a) + s, to, cor, 0), to);
    }
    assert.deepEqual(c.bad.slice(0, 5), []);
  }
});

test('#5506 SFTAC by #Slit6 and by Wb, -16 to 16: arithmetic to the right, to the left with its overflow', () => {
  for (let k = -16; k <= 16; k++) for (const [line, regs] of [[`sftac A, #${k}`, {}], ['sftac B, w2', { W2: k & 0xffff }]]) {
    const c = checker(line), to = line[6];
    for (const cor of MODES.filter((v) => !(v & (IF | UNSIGNED | MIXED)))) for (const a of ACCS) {
      const v = signed40(a);
      c.run(regs, cor, a, a, 0, refPut(k >= 0 ? v >> BigInt(k) : v << BigInt(-k), to, cor, 0), to);
    }
    assert.deepEqual(c.bad.slice(0, 5), []);
  }
});

test('#5506 SAC and SAC.R: each shift, both roundings (a half to the even one, or up), the write saturation; the accumulator and SR as they were', () => {
  const bad = [];
  for (let k = -8; k < 8; k++) for (const round of [false, true]) {
    const { cpu } = dsp(`sac${round ? '.r' : ''} A, #${k}, w1`);
    for (const cor of [0, RND, SATDW, SATDW | RND]) for (const a of [...ACCS, 0x28000n, 0x38000n, 0xff80008000n, 0xffffff7fffn, 0x00017fffn]) {
      cpu.wr(0x44, cor, 0);
      cpu.wr(0x22, Number(a & 0xffffn), 0); cpu.wr(0x24, Number((a >> 16n) & 0xffffn), 0); cpu.wr(0x26, Number(a >> 32n), 0);
      cpu.sr = 0x010f; cpu.pc = 0x200;
      cpu.step();
      const v = signed40(a), want = refStore(k >= 0 ? v >> BigInt(k) : v << BigInt(-k), cor, round);
      if (cpu.W(1) !== want || getAcc(cpu, 'A') !== a || cpu.sr !== 0x010f) bad.push(`${round ? 'sac.r' : 'sac'} #${k} CORCON ${hex4(cor)} ${show(a)}: ${hex4(cpu.W(1))}, not ${hex4(want)}`);
    }
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test('#5506 CLR: the accumulator 0, its own overflow and saturation flags cleared, the other\'s kept', () => {
  const { cpu } = dsp('clr A', { A: 0x123456789an, B: 5n, SR: 0xfc0f });
  cpu.step();
  assert.deepEqual([getAcc(cpu, 'A'), getAcc(cpu, 'B'), cpu.sr], [0n, 5n, 0x5c0f]);
  const b = dsp('clr B', { A: 7n, B: 5n, SR: 0x5c00 }).cpu;
  b.step();
  assert.deepEqual([getAcc(b, 'A'), getAcc(b, 'B'), b.sr], [7n, 0n, 0x0000]);
});

test('#5506 ED and EDAC: the square of the old difference, the new one (X minus Y, 16 bits) to its register', () => {
  const bad = [], rnd = randoms(7);
  for (const cor of MODES) for (let i = 0; i < 80; i++) {
    const [d, x, y] = [0, 1, 2].map(() => (i % 2 ? rnd(65536) : WORDS[rnd(WORDS.length)])), acc = ACCS[rnd(ACCS.length)], more = i % 3 === 0;
    const { cpu } = dsp(`${more ? 'edac' : 'ed'} w4*w4, B, [w8]+=2, [w10]-=2, w${i % 5 ? 4 : 6}`, { W4: d, W8: 0x1000, W10: 0x1100, 0x1000: x, 0x1100: y, CORCON: cor, B: acc });
    cpu.step();
    const want = refPut((more ? signed40(acc) : 0n) + refProduct(d, d, cor, 4, 4), 'B', cor, 0);
    const got = [show(getAcc(cpu, 'B')), hex4(cpu.sr), cpu.W(i % 5 ? 4 : 6), cpu.W(8), cpu.W(10)], w = [show(want.bits), hex4(want.sr), (x - y) & 0xffff, 0x1002, 0x10fe];
    if (String(got) !== String(w)) bad.push(`${hex4(cor)} ${[d, x, y].map(hex4)}: ${got}, not ${w}`);
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test('#5506 the arithmetic error trap: an overflow into the guard bits (OVATE, OVBTE) and past bit 39 (COVTE), only when enabled; its cause in INTCON1', () => {
  const run = (line, regs) => { const { cpu } = dsp([line, 'nop'], regs); cpu.wr(0x80, regs.enable, 0); cpu.step(); return { cpu, trap: (cpu.trapReq >> 4) & 1, cause: cpu.mem[INTCON1 >> 1] & 0x78c0, log: cpu.log.map((l) => l.text) }; };
  let r = run('add A', { A: 0x7fffffffn, B: 1n, enable: 0x0400, CORCON: 0 });
  assert.deepEqual([r.trap, r.cause, r.log], [1, 0x4000, ['PC 0x000200: accumulator A overflowed into its guard bits: math error trap']]);
  r = run('add B', { A: 0x7fffffffn, B: 1n, enable: 0x0400, CORCON: 0 });
  assert.deepEqual([r.trap, r.cause, r.log], [0, 0, []], 'B\'s not enabled');
  r = run('add B', { A: 0x7fffffffn, B: 1n, enable: 0x0200, CORCON: 0 });
  assert.deepEqual([r.trap, r.cause], [1, 0x2000]);
  r = run('add A', { A: 0x7fffffffffn, B: 1n, enable: 0x0100, CORCON: 0 });
  assert.deepEqual([r.trap, r.cause, r.log], [1, 0x1000, ['PC 0x000200: accumulator A overflowed its 40 bits: math error trap']]);
  // (saturated: no catastrophic overflow; to 1.31: no guard bit used)
  r = run('add A', { A: 0x7fffffffffn, B: 1n, enable: 0x0100, CORCON: SATA | ACCSAT });
  assert.deepEqual([r.trap, r.cause, r.log], [0, 0, []]);
  r = run('add A', { A: 0x7fffffffn, B: 1n, enable: 0x0700, CORCON: SATA });
  assert.deepEqual([r.trap, r.cause, r.log], [0, 0, []]);
});

test('#5506 SFTAC by more than 16: the accumulator as it was, the arithmetic error trap with SFTACERR', () => {
  // (Wb's low 6 bits are the shift, whatever is above them)
  for (const k of [17, -17, 31, -32]) for (const above of [0, 0x1240, 0xffc0]) {
    const { cpu } = dsp('sftac A, w1', { W1: above | (k & 63), A: 0x1234n });
    cpu.step();
    assert.deepEqual([getAcc(cpu, 'A'), cpu.trapReq, cpu.mem[INTCON1 >> 1] & 0x80, cpu.log.map((l) => l.text)],
      [0x1234n, 1 << 4, 0x80, [`PC 0x000200: SFTAC by ${k}, not -16 to 16: math error trap`]]);
  }
});

test('#5506 SFTAC by Wb: its low 6 bits alone, the rest of the register left out', () => {
  for (const [w1, want] of [[0x7fff, 0x2468n], [0x8000, 0x1234n], [0x0044, 0x123n], [0xff84, 0x123n]]) {
    const { cpu } = dsp('sftac A, w1', { W1: w1, A: 0x1234n });
    cpu.step();
    assert.deepEqual([getAcc(cpu, 'A'), cpu.trapReq, cpu.log], [want, 0, []], hex4(w1));
  }
});

test('#5506 the mixed-sign mode: W4 and W6 unsigned, W5 and W7 signed, in a square too', () => {
  for (const [line, want] of [['mpy w4*w4, A', 0xfffe0001n], ['mpy w5*w5, A', 1n], ['mpy w6*w6, A', 0xfffe0001n], ['mpy w7*w7, A', 1n], ['mpy w4*w6, A', 0xfffe0001n],
    ['mpy w5*w7, A', 1n], ['mpy w4*w5, A', 0xffffff0001n], ['mpy w5*w6, A', 0xffffff0001n], ['mpy w4*w7, A', 0xffffff0001n], ['ed w5*w5, A, [w8], [w10], w4', 1n]]) {
    const { cpu } = dsp(line, { W4: 0xffff, W5: 0xffff, W6: 0xffff, W7: 0xffff, W8: 0x1000, W10: 0x1100, CORCON: MIXED | IF });
    cpu.step();
    assert.equal(show(getAcc(cpu, 'A')), show(want), line);
  }
});

test('#5506 MUL.UU, US, SU, SS to an accumulator: the instruction\'s signs whatever US, doubled as a fraction, no flag nor saturation; Wnd as ever', () => {
  const bad = [];
  for (const [kind, sb, ss] of [['uu', 0, 0], ['us', 0, 1], ['su', 1, 0], ['ss', 1, 1]]) for (const to of ['A', 'B']) for (const cor of MODES) for (const x of WORDS) for (const y of WORDS) {
    if (to === 'B' && x !== y) continue;
    const { cpu } = dsp(`mul.${kind} w3, [w1++], ${to}`, { W3: x, W1: 0x1000, 0x1000: y, CORCON: cor, A: 5n, B: 6n });
    cpu.sr = 0xc40f; cpu.step();
    const s = (v, on) => (on ? BigInt.asIntN(16, BigInt(v)) : BigInt(v)), p = s(x, sb) * s(y, ss) * (cor & IF ? 1n : 2n);
    const got = [show(getAcc(cpu, to)), getAcc(cpu, to === 'A' ? 'B' : 'A'), cpu.sr, cpu.W(1)], want = [show(BigInt.asUintN(40, p)), to === 'A' ? 6n : 5n, 0xcc0f & ~0x0400, 0x1002];
    if (String(got) !== String(want)) bad.push(`${kind} ${hex4(cor)} ${hex4(x)} ${hex4(y)}: ${got}, not ${want}`);
  }
  assert.deepEqual(bad.slice(0, 5), []);
  const { cpu } = dsp('mul.ss w3, w4, w6', { W3: 0xffff, W4: 2, A: 9n });
  cpu.step();
  assert.deepEqual([cpu.W(6), cpu.W(7), getAcc(cpu, 'A')], [0xfffe, 0xffff, 9n]);
  // (a literal has no signed form: op<6:5> = 11 with op<15> is no instruction)
  const c = dsp('nop').cpu;
  c.prog[0x100] = 0xb88762; c.step();
  assert.equal(c.resetCause, 'illegal instruction 0xB88762');
});

test('#5506 DIVF: the quotient of two fractions and its remainder, 18 cycles as a REPEAT\'s target; a divide by zero\'s trap with DIV0ERR', () => {
  const rnd = randoms(3), bad = [];
  for (let i = 0; i < 400; i++) {
    const n = rnd(65536), m = i < 4 ? 0 : rnd(65536), sm = BigInt.asIntN(16, BigInt(m)), sn = BigInt.asIntN(16, BigInt(n));
    if (n === 0 || (sm < 0n ? -sm : sm) >= (sn < 0n ? -sn : sn)) continue;
    const { cpu, end } = dsp(['repeat #17', 'divf w8, w9'], { W8: m, W9: n });
    const c0 = cpu.cycles;
    while (cpu.pc !== end) cpu.step();
    const q = (sm << 15n) / sn, r = (sm << 15n) % sn;
    if (cpu.W(0) !== Number(q & 0xffffn) || cpu.W(1) !== Number(r & 0xffffn) || cpu.cycles - c0 !== 19 || (cpu.sr & 0xf & ~1) !== ((r < 0n ? 8 : 0) | (r === 0n ? 2 : 0)))
      bad.push(`${hex4(m)} / ${hex4(n)}: ${hex4(cpu.W(0))} ${hex4(cpu.W(1))} SR ${hex4(cpu.sr)} ${cpu.cycles - c0}`);
  }
  assert.deepEqual(bad.slice(0, 5), []);
  const over = dsp(['repeat #17', 'divf w8, w9'], { W8: 0x4000, W9: 0x4000 });
  while (over.cpu.pc !== over.end) over.cpu.step();
  assert.equal(over.cpu.sr & 4, 4, 'a quotient of 1 is no fraction: OV');
  const zero = dsp(['repeat #17', 'divf w8, w9'], { W8: 1, W9: 0 }).cpu;
  zero.step(); zero.step();
  assert.deepEqual([zero.trapReq, zero.mem[INTCON1 >> 1] & 0x40, zero.log.map((l) => l.text)], [1 << 4, 0x40, ['PC 0x000202: a divide by zero: math error trap']]);
});
