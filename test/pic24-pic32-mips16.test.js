// The PIC32MX's MIPS16e instructions (#5506, packages/silinx-pic24/src/pic32/exec16.js): their results against a model
// written here in whole numbers, the extended immediates, SAVE and RESTORE, the jumps and the changes of instruction set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M16, m16, m32, x3, wide16, jal16, bytes16, bytes32, cpuWith, steps, word, texts, random, AT, DATA } from './pic24-pic32-lib.mjs';

const B = BigInt, S = (v) => Number(BigInt.asIntN(32, v)), U = (v) => BigInt.asUintN(32, B(v));
const T = 24, X = 4, Y = 5;   // (rx r4, ry r5 in every one-instruction test)
/** One instruction (its halfwords) run in MIPS16e with registers set: the CPU. */
function one(halves, regs = {}, more = {}) {
  const cpu = cpuWith({ [AT]: bytes16([halves].flat()), ...more }, { isa: 1 });
  for (const [n, v] of Object.entries(regs)) cpu.r[n] = v;
  return steps(cpu, 1);
}

test('#5506 MIPS16e: known words: NOP is MOVE $0, $16; JR ra; a table entry never reserved', () => {
  assert.deepEqual([m16('MOV32R'), m16('JRRA'), m16('JRCRA')], [0x6500, 0xe820, 0xe8a0]);
  for (const name of Object.keys(M16)) {
    const cpu = one([m16(name), name === 'EXTEND' ? m16('LI') : 0x6500], { 29: DATA, 2: DATA, 3: DATA, 16: DATA }, {});
    assert.ok(!cpu.log.some((e) => /no instruction/.test(e.text)), `${name}: ${texts(cpu)}`);
  }
  assert.deepEqual(texts(one(0x3801)), ['warning: exception: 0x3801 (MIPS16e) is no instruction of the PIC32MX\'s']);
  assert.deepEqual(texts(one([m16('EXTEND', { i: 1 }), m16('ADDU')])), ['warning: exception: 0xF001 0xE001 (MIPS16e) is no instruction of the PIC32MX\'s']);
});

test('#5506 MIPS16e: the register instructions, 200 operands each', () => {
  const v = random(16), n5 = (a) => U(a) % 32n;
  const RR = {   // [the register written, its value]
    ADDU: (a, b) => [2, B(a) + B(b)], SUBU: (a, b) => [2, B(a) - B(b)], AND: (a, b) => [X, U(a) & U(b)], OR: (a, b) => [X, U(a) | U(b)], XOR: (a, b) => [X, U(a) ^ U(b)],
    NOT: (a, b) => [X, -1n - B(b)], NEG: (a, b) => [X, -B(b)], CMP: (a, b) => [T, U(a) ^ U(b)], SLT: (a, b) => [T, a < b ? 1n : 0n], SLTU: (a, b) => [T, U(a) < U(b) ? 1n : 0n],
    SLLV: (a, b) => [Y, U(b) << n5(a)], SRLV: (a, b) => [Y, U(b) >> n5(a)], SRAV: (a, b) => [Y, B(b) >> n5(a)],
    ZEB: (a) => [X, U(a) % 256n], ZEH: (a) => [X, U(a) % 65536n], SEB: (a) => [X, BigInt.asIntN(8, B(a))], SEH: (a) => [X, BigInt.asIntN(16, B(a))],
  };
  for (let k = 0; k < 200; k++) {
    const a = v(), b = v();
    for (const [name, f] of Object.entries(RR)) {
      const z = /^(ADDU|SUBU)$/.test(name), only = /^[ZS]E[BH]$/.test(name), [reg, want] = f(a, b);
      assert.equal(one(m16(name, only ? { x: X } : { x: X, y: Y, ...(z ? { z: 2 } : {}) }), { [X]: a, [Y]: b }).r[reg], S(want), `${name} ${a} ${b}`);
    }
    for (let i = 0; i < 8; i++) for (const [name, f] of [['SLL', (x, n) => U(x) << n], ['SRL', (x, n) => U(x) >> n], ['SRA', (x, n) => B(x) >> n]]) {
      assert.equal(one(m16(name, { x: X, y: Y, a: i }), { [Y]: b }).r[X], S(f(b, B(i || 8))), `${name} ${b} by ${i || 8}`);
      const n = i * 4 + 3;
      assert.equal(one([m16('EXTEND', { i: n << 6 }), m16(name, { x: X, y: Y })], { [Y]: b }).r[X], S(f(b, B(n))), `${name} ${b} by ${n}, extended`);
    }
    const p = B(a) * B(b), q = U(a) * U(b), hilo = (c) => [c.hi, c.lo];
    assert.deepEqual(hilo(one(m16('MULT', { x: X, y: Y }), { [X]: a, [Y]: b })), [S(p >> 32n), S(p)]);
    assert.deepEqual(hilo(one(m16('MULTU', { x: X, y: Y }), { [X]: a, [Y]: b })), [S(q >> 32n), S(q)]);
    if (b === 0) continue;
    assert.deepEqual(hilo(one(m16('DIV', { x: X, y: Y }), { [X]: a, [Y]: b })), [S(B(a) % B(b)), S(B(a) / B(b))]);
    assert.deepEqual(hilo(one(m16('DIVU', { x: X, y: Y }), { [X]: a, [Y]: b })), [S(U(a) % U(b)), S(U(a) / U(b))]);
  }
});

test('#5506 MIPS16e: the immediates, short and extended', () => {
  const v = random(8), s16 = (i) => (i >= 0x8000 ? i - 0x10000 : i), s8 = (i) => (i >= 128 ? i - 256 : i);
  for (let k = 0; k < 300; k++) {
    const a = v(), i = v.below(256), w = v.below(65536), big = (n) => B(n);
    const short = (name) => one(m16(name, { x: X, i }), { [X]: a, 29: a }), long = (name) => one(wide16(name, { x: X }, w), { [X]: a, 29: a });
    const both = (name, reg, f, si = i, li = s16(w)) => { assert.equal(short(name).r[reg], f(si), `${name} ${a} ${i}`); assert.equal(long(name).r[reg], f(li), `${name} ${a} ${w}, extended`); };
    both('ADDIU', X, (n) => S(big(a) + big(n)), s8(i));
    both('ADDIUSP', X, (n) => S(big(a) + big(n)), i * 4);
    both('ADDIUPC', X, (n) => S(big(AT) + big(n)), i * 4);
    both('SLTI', T, (n) => (a < n ? 1 : 0));
    both('SLTIU', T, (n) => (U(a) < U(n) ? 1 : 0));
    both('LI', X, (n) => n, i, w);
    both('CMPI', T, (n) => S(U(a) ^ big(n)), i, w);
    assert.equal(one(m16('ADJSP', { i }), { 29: a }).r[29], S(big(a) + big(s8(i) * 8)));
    assert.equal(one(wide16('ADJSP', {}, w), { 29: a }).r[29], S(big(a) + big(s16(w))));
    // ADDIU ry, rx: 4 bits signed; extended 15, its top 4 EXTEND's last
    const n4 = i & 15, n15 = w & 0x7fff;
    assert.equal(one(m16('ADDIU3', { x: X, y: Y, i: n4 }), { [X]: a }).r[Y], S(big(a) + big(n4 >= 8 ? n4 - 16 : n4)));
    assert.equal(one([m16('EXTEND', { i: (((n15 >> 4) & 127) << 4) | (n15 >> 11) }), m16('ADDIU3', { x: X, y: Y, i: n15 & 15 })], { [X]: a }).r[Y], S(big(a) + big(n15 >= 0x4000 ? n15 - 0x8000 : n15)));
  }
});

test('#5506 MIPS16e: the loads and stores, their offsets by their size, by SP and by the PC', () => {
  const mem = Array.from({ length: 1100 }, (_, i) => (i * 37 + 129) & 255), le = (at, n) => mem.slice(at, at + n).reduceRight((x, y) => x * 256 + y, 0);
  const signed = (x, n) => (x >= 2 ** (8 * n - 1) ? x - 2 ** (8 * n) : x);
  for (const [name, n, sign] of [['LB', 1, 1], ['LBU', 1, 0], ['LH', 2, 1], ['LHU', 2, 0], ['LW', 4, 1]]) for (const i of [0, 1, 31]) {
    const want = (at) => (sign ? signed(le(at, n), n) : le(at, n));
    assert.equal(one(m16(name, { x: X, y: Y, i }), { [X]: DATA }, { [DATA]: mem }).r[Y], want(i * n), name);
    assert.equal(one(wide16(name, { x: X, y: Y }, 0x10000 - 4 * i), { [X]: DATA + 200 }, { [DATA]: mem }).r[Y], want(200 - 4 * i), `${name}, extended`);
  }
  for (const [name, n] of [['SB', 1], ['SH', 2], ['SW', 4]]) {
    const cpu = one(m16(name, { x: X, y: Y, i: 3 }), { [X]: DATA, [Y]: 0x12345678 });
    assert.deepEqual([cpu.bus.read(0x4000 + 3 * n, n), cpu.bus.read(0x4000 + 4 * n, n)], [0x12345678 % 2 ** (8 * n), 0], name);
  }
  assert.equal(one(m16('LWSP', { x: X, i: 255 }), { 29: DATA }, { [DATA]: mem }).r[X], le(1020, 4) | 0);
  assert.equal(word(one(m16('SWSP', { x: X, i: 2 }), { 29: DATA, [X]: 77 }), DATA + 8), 77);
  assert.equal(word(one(m16('SWRASP', { i: 2 }), { 29: DATA, 31: 78 }), DATA + 8), 78);
  // by the PC: its word's address; in a jump's delay slot, the jump's
  assert.equal(steps(cpuWith({ [AT]: bytes16([0x6500, m16('LWPC', { x: X, i: 1 }), 0x5678, 0x1234]) }, { isa: 1 }), 2).r[X], 0x12345678);
  const slot = steps(cpuWith({ [AT]: bytes16([0x6500, m16('JRRA'), m16('LWPC', { x: X, i: 1 }), 0, 0x4321, 0x8765]) }, { isa: 1 }), 3);
  assert.equal(slot.r[X], m16('LWPC', { x: X, i: 1 }), 'the jump at AT + 2: the word at AT + 4 (this load\'s own halfword, then 0), not the one at AT + 8');
});

test('#5506 MIPS16e: the branches have no delay slot; short and extended, forward and back', () => {
  const go = (halves, regs) => one(halves, regs).pc - AT;
  assert.deepEqual([go(m16('B', { i: 5 })), go(m16('B', { i: 0x7ff })), go(wide16('B', {}, 1000)), go(wide16('B', {}, 0xfffe))], [12, 0, 2004, 0]);
  for (const [name, reg, on0] of [['BEQZ', X, true], ['BNEZ', X, false], ['BTEQZ', T, true], ['BTNEZ', T, false]]) {
    const f = reg === X ? { x: X } : {};
    assert.deepEqual([go(m16(name, { ...f, i: 5 }), { [reg]: 0 }), go(m16(name, { ...f, i: 5 }), { [reg]: 3 })], on0 ? [12, 2] : [2, 12], name);
    assert.deepEqual([go(wide16(name, f, 1000), { [reg]: 0 }), go(wide16(name, f, 1000), { [reg]: 3 })], on0 ? [2004, 4] : [4, 2004], `${name}, extended`);
  }
});

test('#5506 MIPS16e: MOVE between all 32 registers and the eight', () => {
  for (let n = 1; n < 32; n++) {
    assert.equal(one(m16('MOV32R', { l: n & 7, h: n >> 3, z: x3(17) }), { 17: 1000 + n }).r[n], 1000 + n);
    assert.equal(one(m16('MOVR32', { y: x3(16), r: n }), { [n]: 2000 + n }).r[16], 2000 + n);
  }
});

test('#5506 the two instruction sets call each other: JALX, JR and JALR by bit 0, the compact jumps', () => {
  const f16 = AT + 0x100, f32 = AT + 0x200, j = (f16 >>> 2) & 0x3ffffff;
  // main (MIPS32) JALX f16; f16: JALX f32 with its slot; f32: JR ra with its slot; back in f16: JRC to what main left in r2
  const cpu = cpuWith({
    [AT]: bytes32([m32('JALX', { j }), m32('ADDU', { d: 2, s: 31 })]),
    [f16]: bytes16([...jal16(f32, 1), m16('LI', { x: 3, i: 3 }), m16('ADDIU', { x: 3, i: 10 }), m16('JRC', { x: 2 }), m16('LI', { x: 3, i: 99 })]),
    [f32]: bytes32([m32('JR', { s: 31 }), m32('ADDIU', { s: 3, t: 3, i: 100 })]),
  });
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.isa, cpu.r[31] >>> 0], [f16, 1, AT + 8]);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.isa, cpu.r[31] >>> 0], [f32, 0, (f16 + 6) + 1]);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.isa, cpu.r[3]], [f16 + 6, 1, 103]);
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.isa, cpu.r[3], cpu.log], [AT + 8, 0, 113, []]);
  const link = (name) => { const c = one([m16(name, { x: X }), 0x6500], { [X]: f16 | 1 }); if (name === 'JALR') steps(c, 1); return [c.pc, c.isa, c.r[31] >>> 0]; };
  assert.deepEqual([link('JALR'), link('JALRC')], [[f16, 1, AT + 5], [f16, 1, AT + 3]]);
  const same = steps(cpuWith({ [AT]: bytes16([...jal16(f16), 0x6500]) }, { isa: 1 }), 2);
  assert.deepEqual([same.pc, same.isa, same.r[31] >>> 0], [f16, 1, AT + 7]);
});

test('#5506 SAVE and RESTORE: the short form, the extended with arguments, statics and s2 to s8', () => {
  const sp = DATA + 0x200, regs = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [i + 1, i + 1 === 29 ? sp : 500 + i + 1]));
  const frame = (cpu, at, n) => Array.from({ length: n }, (_, i) => word(cpu, at + 4 * i));
  // ra, s1, s0 from the top down; a frame field of 0 is 128 bytes
  const short = one(m16('SVRS', { i: 0x80 | 0x70 | 4 }), regs);
  assert.deepEqual([short.r[29] >>> 0, frame(short, sp - 12, 3)], [sp - 32, [516, 517, 531]]);
  assert.equal(one(m16('SVRS', { i: 0x80 }), regs).r[29] >>> 0, sp - 128);
  // two arguments in the caller's frame, one static (a3), s2 to s8, a frame of 0x120 bytes: 36 * 8 = 0x24 * 8
  const ext = (save) => [m16('EXTEND', { i: (7 << 8) | (2 << 4) | 9 }), m16('SVRS', { i: (save ? 0x80 : 0) | 0x70 | 4 })];
  const long = one(ext(true), regs);
  assert.deepEqual([long.r[29] >>> 0, frame(long, sp - 44, 13)], [sp - 0x120, [507, 516, 517, 518, 519, 520, 521, 522, 523, 530, 531, 504, 505]]);
  const cpu = cpuWith({ [AT]: bytes16([...ext(true), ...ext(false)]) }, { isa: 1 });
  for (const [n, v] of Object.entries(regs)) cpu.r[n] = v;
  steps(cpu, 1);
  for (const n of [7, 16, 17, 18, 19, 20, 21, 22, 23, 30, 31, 4]) cpu.r[n] = 0;
  steps(cpu, 1);
  assert.deepEqual([...cpu.r].map((v, n) => (n && v !== regs[n] && (v >>> 0) !== regs[n] ? n : 0)).filter(Boolean), [4], 'all back but an argument');
  assert.deepEqual(texts(one([m16('EXTEND', { i: 15 }), m16('SVRS', { i: 0x80 })], regs)), ['warning: exception: 0xF00F 0x6480 (MIPS16e) is no instruction of the PIC32MX\'s']);
});
