// The PIC18's core (#5506, packages/silinx-pic24/src/pic18): the arithmetic, logic, rotations, multiplication, DAW, the
// compares and the skips, on every value and every carry, against a reference computed here bit by bit; their cycles.
// The expected values are the PIC18FXX2 data sheet's (DS39564C sections 7.0 and 20.1). No warnings, asserted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuWith, op, put, texts, R, TABLE } from './pic24-pic18-lib.mjs';

const C = 1, DC = 2, Z = 4, OV = 8, N = 16, ALL = 31;

// a ripple adder: the sum, the carries out of bits 7 and 3, the overflow (the carries into and out of bit 7 apart)
function adder(a, b, c) {
  let sum = 0, dc = 0, into7 = 0;
  for (let i = 0; i < 8; i++) {
    const x = (a >> i) & 1, y = (b >> i) & 1;
    if (i === 7) into7 = c;
    sum |= (x ^ y ^ c) << i;
    c = (x & y) | (c & (x ^ y));
    if (i === 3) dc = c;
  }
  return { res: sum, st: (c ? C : 0) | (dc ? DC : 0) | (sum === 0 ? Z : 0) | (into7 !== c ? OV : 0) | (sum > 127 ? N : 0), mask: ALL };
}
const zn = (res, more = 0, mask = Z | N) => ({ res, st: more | (res === 0 ? Z : 0) | (res > 127 ? N : 0), mask });
const none = (res, skip = false) => ({ res, st: 0, mask: 0, skip });
const not = (v) => 255 - v;

// f and W, with the carry before
const TWO = {
  ADDWF: (w, f) => adder(f, w, 0), ADDWFC: (w, f, c) => adder(f, w, c),
  SUBWF: (w, f) => adder(f, not(w), 1), SUBWFB: (w, f, c) => adder(f, not(w), c), SUBFWB: (w, f, c) => adder(w, not(f), c),
  ANDWF: (w, f) => zn(f & w), IORWF: (w, f) => zn(f | w), XORWF: (w, f) => zn(f ^ w),
};
const LITERAL = {
  ADDLW: (w, k) => adder(w, k, 0), SUBLW: (w, k) => adder(k, not(w), 1),
  ANDLW: (w, k) => zn(w & k), IORLW: (w, k) => zn(w | k), XORLW: (w, k) => zn(w ^ k),
};
const ONE = {
  COMF: (f) => zn(not(f)), MOVF: (f) => zn(f), INCF: (f) => adder(f, 1, 0), DECF: (f) => adder(f, 255, 0),
  SWAPF: (f) => none((f % 16) * 16 + Math.floor(f / 16)),
  RLCF: (f, c) => zn((f * 2) % 256 + c, f > 127 ? C : 0, C | Z | N), RRCF: (f, c) => zn(Math.floor(f / 2) + 128 * c, f % 2, C | Z | N),
  RLNCF: (f) => zn((f * 2) % 256 + (f > 127 ? 1 : 0)), RRNCF: (f) => zn(Math.floor(f / 2) + 128 * (f % 2)),
  DECFSZ: (f) => none((f + 255) % 256, f === 1), INCFSZ: (f) => none((f + 1) % 256, f === 255),
  DCFSNZ: (f) => none((f + 255) % 256, f !== 1), INFSNZ: (f) => none((f + 1) % 256, f !== 255),
};

// one instruction at 0 with W, 0x20 and STATUS given: what it leaves
const F = 0x20;
function run(cpu, word, w, f, status) {
  const m = cpu.mem;
  cpu.prog[0] = word; cpu.pc = 0; m[R.WREG] = w; m[F] = f; m[R.STATUS] = status;
  const n = cpu.step();
  return [n, cpu.pc, m[R.WREG], m[F], m[R.STATUS]];
}
function same(got, exp, what) { if (got.join() !== exp.join()) assert.deepEqual(got, exp, what); }
const after = (want, before) => (want.st & want.mask) | (before & ~want.mask & ALL);

test('#5506 every instruction of table 20-2 has its opcode, 75 of them, none shared', () => {
  assert.equal(Object.keys(TABLE).length, 75);
  const patterns = Object.entries(TABLE).map(([name, t]) => [name, t.replace(/ /g, '').slice(0, 16)]);
  for (const [a, p] of patterns) for (const [b, q] of patterns) {
    if (a < b) assert.ok([...p].some((x, i) => x !== q[i] && '01'.includes(x) && '01'.includes(q[i])), `${a} and ${b}`);
  }
  assert.deepEqual([op('ADDWF', 0x20, 1, 1), op('BSF', 3, 5), op('GOTO', 0x7ffe), op('LFSR', 2, 0x3ab), op('BRA', -1), op('MOVFF', 0x123, 0xfe8), op('CALL', 0x12344, 1)],
    [[0x2720], [0x8a03], [0xefff, 0xf03f], [0xee23, 0xf0ab], [0xd7ff], [0xc123, 0xffe8], [0xeda2, 0xf091]]);
});

test('#5506 the arithmetic and the logic on every W, f and carry: the result, N, OV, Z, DC and C, to W and to f, 1 cycle', () => {
  const cpu = cpuWith([]);
  for (const [name, ref] of Object.entries(TWO)) {
    const toW = op(name, F, 0)[0], toF = op(name, F, 1)[0];
    for (let w = 0; w < 256; w++) for (let f = 0; f < 256; f++) for (let c = 0; c < 2; c++) {
      const want = ref(w, f, c), before = ((w ^ f) & 0x1e) | c, st = after(want, before);
      same(run(cpu, toW, w, f, before), [1, 2, want.res, f, st], `${name} w=${w} f=${f} c=${c} to W`);
      same(run(cpu, toF, w, f, before), [1, 2, w, want.res, st], `${name} w=${w} f=${f} c=${c} to f`);
    }
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the same with a literal, on every W, k and carry', () => {
  const cpu = cpuWith([]);
  for (const [name, ref] of Object.entries(LITERAL)) for (let k = 0; k < 256; k++) {
    const word = op(name, k)[0];
    for (let w = 0; w < 256; w++) for (let c = 0; c < 2; c++) {
      const want = ref(w, k), before = ((w ^ k) & 0x1e) | c;
      same(run(cpu, word, w, 0x5a, before), [1, 2, want.res, 0x5a, after(want, before)], `${name} w=${w} k=${k}`);
    }
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the one-operand instructions on every value and every STATUS, to W and to f; a skip takes 2 cycles', () => {
  const cpu = cpuWith([]);
  for (const [name, ref] of Object.entries(ONE)) for (let f = 0; f < 256; f++) for (let before = 0; before < 32; before++) {
    const want = ref(f, before & 1), n = want.skip ? 2 : 1, st = after(want, before);
    cpu.prog[1] = 0;   // (a NOP skipped: one word)
    same(run(cpu, op(name, F, 0)[0], 0xa5, f, before), [n, 2 * n, want.res, f, st], `${name} ${f} ${before} to W`);
    same(run(cpu, op(name, F, 1)[0], 0xa5, f, before), [n, 2 * n, 0xa5, want.res, st], `${name} ${f} ${before} to f`);
  }
  for (let f = 0; f < 256; f++) for (let before = 0; before < 32; before++) {
    const neg = adder(not(f), 0, 1);
    same(run(cpu, op('NEGF', F)[0], 0xa5, f, before), [1, 2, 0xa5, neg.res, neg.st], `NEGF ${f}`);
    same(run(cpu, op('CLRF', F)[0], 0xa5, f, before), [1, 2, 0xa5, 0, before | Z], `CLRF ${f}`);
    same(run(cpu, op('SETF', F)[0], 0xa5, f, before), [1, 2, 0xa5, 255, before], `SETF ${f}`);
    same(run(cpu, op('MOVWF', F)[0], 0xa5, f, before), [1, 2, 0xa5, 0xa5, before], `MOVWF ${f}`);
    same(run(cpu, op('MOVLW', f)[0], 0xa5, 1, before), [1, 2, f, 1, before], `MOVLW ${f}`);
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the compares (unsigned) and TSTFSZ on every pair: they skip, nothing else changes', () => {
  const cpu = cpuWith([]);
  cpu.prog[1] = 0;
  const REF = { CPFSEQ: (w, f) => f === w, CPFSGT: (w, f) => f > w, CPFSLT: (w, f) => f < w, TSTFSZ: (w, f) => f === 0 };
  for (const [name, ref] of Object.entries(REF)) for (let w = 0; w < 256; w++) for (let f = 0; f < 256; f++) {
    const n = ref(w, f) ? 2 : 1;
    same(run(cpu, op(name, F)[0], w, f, w & 31), [n, 2 * n, w, f, w & 31], `${name} w=${w} f=${f}`);
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the hardware multiplier (section 7.0): every product in PRODH:PRODL, 1 cycle, no flag', () => {
  const cpu = cpuWith([]);
  for (let w = 0; w < 256; w++) for (let f = 0; f < 256; f++) {
    // (by repeated doubling, not by the multiplication under test)
    let p = 0;
    for (let i = 0; i < 8; i++) if ((f >> i) & 1) p += w * 2 ** i;
    for (const [word, other] of [[op('MULWF', F)[0], f], [op('MULLW', f)[0], 7]]) {
      same([...run(cpu, word, w, other, 21), cpu.mem[R.PRODH] * 256 + cpu.mem[R.PRODL]], [1, 2, w, other, 21, p], `${w} x ${f}`);
    }
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 DAW: the sum of every two packed BCD numbers, with and without a carry in, is packed BCD, C its hundreds', () => {
  const cpu = cpuWith([]), bcd = (n) => Math.floor(n / 10) * 16 + (n % 10);
  for (let a = 0; a < 100; a++) for (let b = 0; b < 100; b++) for (let c = 0; c < 2; c++) {
    const sum = a + b + c;
    run(cpu, op('ADDWFC', F, 0)[0], bcd(a), bcd(b), c);
    cpu.prog[0] = op('DAW')[0]; cpu.pc = 0;
    same([cpu.step(), cpu.w, cpu.mem[R.STATUS] & C], [1, bcd(sum % 100), sum > 99 ? 1 : 0], `${a} + ${b} + ${c}`);
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the data sheet\'s own examples (section 20.1): the values before and after', () => {
  // [instruction, operands (0x20 the register), { before }, { after }]; f, W, C, DC, Z, N
  const EXAMPLES = [
    ['ADDLW', [0x15], { W: 0x10 }, { W: 0x25 }], ['ADDWF', [F, 0], { W: 0x17, f: 0xc2 }, { W: 0xd9, f: 0xc2 }],
    ['ADDWFC', [F, 0], { C: 1, f: 2, W: 0x4d }, { C: 0, f: 2, W: 0x50 }], ['ANDLW', [0x5f], { W: 0xa3 }, { W: 3 }],
    ['ANDWF', [F, 0], { W: 0x17, f: 0xc2 }, { W: 2, f: 0xc2 }], ['BCF', [F, 7], { f: 0xc7 }, { f: 0x47 }], ['BSF', [F, 7], { f: 0x0a }, { f: 0x8a }],
    ['BTG', [F, 4], { f: 0x75 }, { f: 0x65 }], ['COMF', [F, 0], { f: 0x13 }, { f: 0x13, W: 0xec }],
    ['DAW', [], { W: 0xa5, C: 0, DC: 0 }, { W: 0x05, C: 1, DC: 0 }], ['DAW', [], { W: 0xce, C: 0, DC: 0 }, { W: 0x34, C: 1, DC: 0 }],
    ['DECF', [F, 1], { f: 1, Z: 0 }, { f: 0, Z: 1 }], ['INCF', [F, 1], { f: 0xff, Z: 0 }, { f: 0, Z: 1, C: 1, DC: 1 }],
    ['IORLW', [0x35], { W: 0x9a }, { W: 0xbf }], ['IORWF', [F, 0], { f: 0x13, W: 0x91 }, { f: 0x13, W: 0x93 }],
    ['MULLW', [0xc4], { W: 0xe2 }, { W: 0xe2, P: 0xad08 }], ['MULWF', [F], { W: 0xc4, f: 0xb5 }, { W: 0xc4, f: 0xb5, P: 0x8a94 }],
    ['NEGF', [F], { f: 0x3a }, { f: 0xc6 }], ['RLCF', [F, 0], { f: 0xe6, C: 0 }, { f: 0xe6, W: 0xcc, C: 1 }], ['RLNCF', [F, 1], { f: 0xab }, { f: 0x57 }],
    ['RRCF', [F, 0], { f: 0xe6, C: 0 }, { f: 0xe6, W: 0x73, C: 0 }], ['RRNCF', [F, 1], { f: 0xd7 }, { f: 0xeb }], ['SWAPF', [F, 1], { f: 0x53 }, { f: 0x35 }],
    ['SUBFWB', [F, 1], { f: 3, W: 2, C: 1 }, { f: 0xff, W: 2, C: 0, Z: 0, N: 1 }], ['SUBFWB', [F, 0], { f: 2, W: 5, C: 1 }, { f: 2, W: 3, C: 1, Z: 0, N: 0 }],
    ['SUBFWB', [F, 1], { f: 1, W: 2, C: 0 }, { f: 0, W: 2, C: 1, Z: 1, N: 0 }], ['SUBLW', [2], { W: 1 }, { W: 1, C: 1, Z: 0, N: 0 }],
    ['SUBLW', [2], { W: 2 }, { W: 0, C: 1, Z: 1, N: 0 }], ['SUBLW', [2], { W: 3 }, { W: 0xff, C: 0, Z: 0, N: 1 }],
    ['SUBWF', [F, 1], { f: 3, W: 2 }, { f: 1, W: 2, C: 1, Z: 0, N: 0 }], ['SUBWF', [F, 0], { f: 2, W: 2 }, { f: 2, W: 0, C: 1, Z: 1, N: 0 }],
    ['SUBWF', [F, 1], { f: 1, W: 2 }, { f: 0xff, W: 2, C: 0, Z: 0, N: 1 }], ['SUBWFB', [F, 1], { f: 0x19, W: 0x0d, C: 1 }, { f: 0x0c, W: 0x0d, C: 1, Z: 0, N: 0 }],
    ['SUBWFB', [F, 0], { f: 0x1b, W: 0x1a, C: 0 }, { f: 0x1b, W: 0, C: 1, Z: 1, N: 0 }], ['SUBWFB', [F, 1], { f: 3, W: 0x0e, C: 1 }, { f: 0xf5, W: 0x0e, C: 0, Z: 0, N: 1 }],
  ];
  const cpu = cpuWith([]), FLAG = { C, DC, Z, N };
  for (const [name, args, before, want] of EXAMPLES) {
    const status = Object.entries(FLAG).reduce((s, [k, bit]) => s | (before[k] ? bit : 0), 0);
    const [, , W, f, st] = run(cpu, op(name, ...args)[0], before.W ?? 0, before.f ?? 0, status);
    const got = { W, f, P: cpu.mem[R.PRODH] * 256 + cpu.mem[R.PRODL], ...Object.fromEntries(Object.entries(FLAG).map(([k, bit]) => [k, st & bit ? 1 : 0])) };
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, got[k]])), want, `${name} ${JSON.stringify(before)}`);
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 the bit instructions on every bit and value; BTG', () => {
  const cpu = cpuWith([]);
  cpu.prog[1] = 0;
  for (let b = 0; b < 8; b++) for (let f = 0; f < 256; f++) {
    const m = 2 ** b, set = Math.floor(f / m) % 2 === 1;
    const go = (name) => { const [n, pc, w, v, st] = run(cpu, op(name, F, b)[0], 9, f, 19); same([w, st], [9, 19], name); return [n, pc, v]; };
    same(go('BCF'), [1, 2, set ? f - m : f]);
    same(go('BSF'), [1, 2, set ? f : f + m]);
    same(go('BTG'), [1, 2, set ? f - m : f + m]);
    same(go('BTFSC'), set ? [1, 2, f] : [2, 4, f]);
    same(go('BTFSS'), set ? [2, 4, f] : [1, 2, f]);
  }
  assert.deepEqual(texts(cpu), []);
});

test('#5506 a skip over a two-word instruction takes 3 cycles and lands after both words; over any other, 2', () => {
  const cpu = cpuWith([]);
  for (const [line, two] of [[['MOVFF', 1, 2], 1], [['CALL', 0x40, 1], 1], [['GOTO', 0x40], 1], [['LFSR', 1, 0x123], 1], [['BRA', 5], 0], [['RCALL', 5], 0], [['BZ', 5], 0], [['MOVLW', 5], 0]]) {
    cpu.mem[F] = 0;
    put(cpu, [['TSTFSZ', F], line, ['NOP']]);
    assert.deepEqual([cpu.step(), cpu.pc], two ? [3, 6] : [2, 4], line.join(' '));
  }
  assert.deepEqual(texts(cpu), []);
});
