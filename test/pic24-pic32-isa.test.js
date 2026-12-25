// The PIC32MX's MIPS32 instructions (#5506, packages/silinx-pic24/src/pic32/exec.js), each run on random and corner
// operands and compared with a model of its own written here in 64-bit whole numbers (BigInt), and with words whose
// encoding is known from any MIPS compiler's output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M32, m32, bytes32, cpuWith, steps, word, texts, random, AT, DATA } from './pic24-pic32-lib.mjs';

const S = (v) => BigInt.asIntN(32, v), U = (v) => BigInt.asUintN(32, BigInt(v)), B = BigInt;
const bitsOf = (v) => U(v).toString(2).padStart(32, '0');
const fromBits = (s) => Number(S(B(`0b${s}`)));

test('#5506 the tables\' words are those of known MIPS code', () => {
  const known = [
    [0x27bdffe8, 'ADDIU', { s: 29, t: 29, i: 0xffe8 }], [0xafbf0014, 'SW', { s: 29, t: 31, i: 20 }], [0x8fbf0014, 'LW', { s: 29, t: 31, i: 20 }],
    [0x03e00008, 'JR', { s: 31 }], [0x3c1d8000, 'LUI', { t: 29, i: 0x8000 }], [0x00851021, 'ADDU', { d: 2, s: 4, t: 5 }], [0x40026000, 'MFC0', { t: 2, d: 12 }],
    [0x42000018, 'ERET'], [0x41606000, 'DI'], [0x41606020, 'EI'], [0x42000020, 'WAIT'], [0x7c03e83b, 'RDHWR', { t: 3, d: 29 }], [0x0000000d, 'BREAK'], [0x0000000c, 'SYSCALL'],
    [0x000000c0, 'SLL', { a: 3 }], [0x0000000f, 'SYNC'], [0x70851002, 'MUL', { d: 2, s: 4, t: 5 }], [0x0085001a, 'DIV', { s: 4, t: 5 }], [0x00001012, 'MFLO', { d: 2 }],
    // (one or two of each group, their fields put together by hand; their groups' encodings agree with LLVM's assembler's tests)
    [0x002511c2, 'ROTR', { d: 2, t: 5, a: 7 }], [0x00851046, 'ROTRV', { d: 2, t: 5, s: 4 }], [0x7c825904, 'INS', { t: 2, s: 4, a: 4, m: 11 }], [0x7c051420, 'SEB', { d: 2, t: 5 }],
    [0x7c051620, 'SEH', { d: 2, t: 5 }], [0x7c0510a0, 'WSBH', { d: 2, t: 5 }], [0x70821020, 'CLZ', { d: 2, t: 2, s: 4 }], [0x70850000, 'MADD', { s: 4, t: 5 }],
    [0x70850005, 'MSUBU', { s: 4, t: 5 }], [0x0491fffe, 'BGEZAL', { s: 4, i: 0xfffe }], [0x048efffe, 'TNEI', { s: 4, i: 0xfffe }], [0x00850034, 'TEQ', { s: 4, t: 5 }],
    [0xc0850008, 'LL', { s: 4, t: 5, i: 8 }], [0xe0850008, 'SC', { s: 4, t: 5, i: 8 }], [0xa8850003, 'SWL', { s: 4, t: 5, i: 3 }], [0xb8850003, 'SWR', { s: 4, t: 5, i: 3 }],
    [0x7000003f, 'SDBBP'], [0x4200001f, 'DERET'],
  ];
  for (const [w, name, fields] of known) assert.equal(m32(name, fields).toString(16), w.toString(16), name);
});

// what each makes of rs (a), rt (b), rd's old value (o), the immediate (i) or the shift amount (n)
const ALU = {
  ADDU: (a, b) => S(B(a) + B(b)), SUBU: (a, b) => S(B(a) - B(b)), AND: (a, b) => S(U(a) & U(b)), OR: (a, b) => S(U(a) | U(b)), XOR: (a, b) => S(U(a) ^ U(b)),
  NOR: (a, b) => S(0xffffffffn - (U(a) | U(b))), SLT: (a, b) => (B(a) < B(b) ? 1n : 0n), SLTU: (a, b) => (U(a) < U(b) ? 1n : 0n), MUL: (a, b) => S(B(a) * B(b)),
  MOVZ: (a, b, o) => (b === 0 ? a : o), MOVN: (a, b, o) => (b !== 0 ? a : o),
  SLLV: (a, b) => S(U(b) << (U(a) % 32n)), SRLV: (a, b) => S(U(b) >> (U(a) % 32n)), SRAV: (a, b) => S(B(b) >> (U(a) % 32n)),
  ROTRV: (a, b) => { const n = Number(U(a) % 32n), s = bitsOf(b); return fromBits(s.slice(32 - n) + s.slice(0, 32 - n)); },
  CLZ: (a) => bitsOf(a).match(/^0*/)[0].length, CLO: (a) => bitsOf(a).match(/^1*/)[0].length,
};
const SHIFT = { SLL: (b, n) => S(U(b) << n), SRL: (b, n) => S(U(b) >> n), SRA: (b, n) => S(B(b) >> n), ROTR: (b, n) => ALU.ROTRV(Number(n), b) };
const ONE = {
  SEB: (b) => fromBits(bitsOf(b)[24].repeat(24) + bitsOf(b).slice(24)), SEH: (b) => fromBits(bitsOf(b)[16].repeat(16) + bitsOf(b).slice(16)),
  WSBH: (b) => { const h = U(b).toString(16).padStart(8, '0').match(/../g); return Number(S(B(`0x${h[1]}${h[0]}${h[3]}${h[2]}`))); },
};
const sx = (i) => BigInt.asIntN(16, B(i));
const IMM = {
  ADDIU: (a, i) => S(B(a) + sx(i)), SLTI: (a, i) => (B(a) < sx(i) ? 1n : 0n), SLTIU: (a, i) => (U(a) < U(sx(i)) ? 1n : 0n),
  ANDI: (a, i) => S(U(a) & B(i)), ORI: (a, i) => S(U(a) | B(i)), XORI: (a, i) => S(U(a) ^ B(i)),
};
/** One instruction run with r4 = a, r5 = b, r2 = o: the CPU. */
function one(w, { a = 0, b = 0, o = 0, hi = 0, lo = 0 } = {}, options = {}) {
  const cpu = cpuWith({ [AT]: bytes32([w]) }, options);
  cpu.r[4] = a; cpu.r[5] = b; cpu.r[2] = o; cpu.hi = hi; cpu.lo = lo;
  return steps(cpu, 1);
}

test('#5506 the arithmetic, the logic, the shifts, the bits: 300 operands each, against BigInt', () => {
  const v = random(5506);
  for (let k = 0; k < 300; k++) {
    const a = v(), b = v(), o = v(), n = v.below(32), i = v() & 0xffff;
    const said = `a ${a} b ${b} o ${o} n ${n} i ${i}`;
    for (const [name, f] of Object.entries(ALU)) assert.equal(one(m32(name, { d: 2, s: 4, t: 5 }), { a, b, o }).r[2], Number(f(a, b, o)), `${name} ${said}`);
    for (const [name, f] of Object.entries(SHIFT)) assert.equal(one(m32(name, { d: 2, t: 5, a: n }), { b }).r[2], Number(f(b, B(n))), `${name} ${said}`);
    for (const [name, f] of Object.entries(ONE)) assert.equal(one(m32(name, { d: 2, t: 5 }), { b }).r[2], f(b), `${name} ${said}`);
    for (const [name, f] of Object.entries(IMM)) assert.equal(one(m32(name, { t: 2, s: 4, i }), { a }).r[2], Number(f(a, i)), `${name} ${said}`);
    // a field of `size` bits at n: taken out, put in
    const size = 1 + v.below(32 - n), s = bitsOf(a), at = 32 - n - size;
    assert.equal(one(m32('EXT', { s: 4, t: 2, m: size - 1, a: n }), { a }).r[2], fromBits(`0${s.slice(at, at + size)}`.padStart(33, '0').slice(-32)), `EXT ${size} ${said}`);
    const d = bitsOf(o);
    assert.equal(one(m32('INS', { s: 4, t: 2, m: n + size - 1, a: n }), { a, o }).r[2], fromBits(d.slice(0, at) + s.slice(32 - size) + d.slice(at + size)), `INS ${size} ${said}`);
  }
  assert.equal(one(m32('LUI', { t: 2, i: 0x8001 })).r[2], 0x80010000 | 0);
  assert.equal(one(m32('ADDIU', { t: 0, s: 4, i: 1 }), { a: 7 }).r[0], 0, 'r0 stays 0');
});

test('#5506 HI and LO: the products, the accumulator, the divisions, against BigInt', () => {
  const v = random(32);
  const P = { MULT: [S, 0n], MULTU: [U, 0n], MADD: [S, 1n], MADDU: [U, 1n], MSUB: [S, -1n], MSUBU: [U, -1n] };
  for (let k = 0; k < 300; k++) {
    const a = v(), b = v(), hi = v(), lo = v(), acc = (U(hi) << 32n) + U(lo);
    for (const [name, [ext, sign]] of Object.entries(P)) {
      const p = ext(B(a)) * ext(B(b)), all = BigInt.asUintN(64, sign ? acc + sign * p : p);
      const cpu = one(m32(name, { s: 4, t: 5 }), { a, b, hi, lo });
      assert.deepEqual([cpu.hi, cpu.lo], [Number(S(all >> 32n)), Number(S(all))], `${name} ${a} ${b} ${hi} ${lo}`);
    }
    if (b === 0) continue;
    for (const [name, ext] of [['DIV', S], ['DIVU', U]]) {
      const x = ext(B(a)), y = ext(B(b)), cpu = one(m32(name, { s: 4, t: 5 }), { a, b });
      assert.deepEqual([cpu.lo, cpu.hi, cpu.log], [Number(S(x / y)), Number(S(x % y)), []], `${name} ${a} ${b}`);
    }
  }
  assert.deepEqual(texts(one(m32('DIV', { s: 4, t: 5 }), { a: 1 })), ['warning: a division by zero: the result in HI and LO is not defined']);
});

test('#5506 HI and LO moved to and from; CACHE, PREF and SYNCI, with no cache, change nothing and say nothing', () => {
  const cpu = cpuWith({ [AT]: bytes32([m32('MTHI', { s: 4 }), m32('MTLO', { s: 5 }), m32('MFHI', { d: 2 }), m32('MFLO', { d: 3 })]) });
  cpu.r[4] = -7; cpu.r[5] = 0x1234567;
  steps(cpu, 4);
  assert.deepEqual([cpu.hi, cpu.lo, cpu.r[2], cpu.r[3], cpu.log], [-7, 0x1234567, -7, 0x1234567, []]);
  for (const [name, fields] of [['CACHE', { s: 4, t: 0x15 }], ['PREF', { s: 4, t: 1 }], ['SYNCI', { s: 4 }]]) {
    const c = cpuWith({ [AT]: bytes32([m32(name, fields)]), [DATA]: [1, 2, 3, 4] });
    c.r[4] = DATA;
    const before = [...c.r];
    steps(c, 1);
    assert.deepEqual([[...c.r], word(c, DATA), c.pc, c.log], [before, 0x04030201, AT + 4, []], name);
  }
});

test('#5506 the loads and stores, whole and in parts, at each byte of a word', () => {
  const mem = [0x81, 0x92, 0x23, 0xf4, 0x15, 0x86, 0x77, 0x08];
  const at = (name, off, { b = 0 } = {}) => {
    const cpu = cpuWith({ [AT]: bytes32([m32(name, { s: 4, t: 5, i: off & 0xffff })]), [DATA]: mem });
    cpu.r[4] = DATA + 4; cpu.r[5] = b;
    return steps(cpu, 1);
  };
  const le = (list) => list.reduceRight((x, y) => x * 256 + y, 0);
  for (let i = 0; i < 8; i++) {
    const signed = (x, n) => (x >= 2 ** (8 * n - 1) ? x - 2 ** (8 * n) : x), off = i - 4;
    assert.equal(at('LBU', off).r[5], mem[i]);
    assert.equal(at('LB', off).r[5], signed(mem[i], 1));
    if (i % 2 === 0) { assert.equal(at('LHU', off).r[5], le(mem.slice(i, i + 2))); assert.equal(at('LH', off).r[5], signed(le(mem.slice(i, i + 2)), 2)); }
    if (i % 4 === 0) assert.equal(at('LW', off).r[5], le(mem.slice(i, i + 4)) | 0);
    // LWL: the bytes of the word up to this one go to the register's top; LWR: those from this one to its bottom
    const w = i & ~3, n = i & 3, old = [0xa1, 0xa2, 0xa3, 0xa4], b = le(old) | 0;
    assert.equal(at('LWL', off, { b }).r[5], le([...old.slice(0, 3 - n), ...mem.slice(w, i + 1)]) | 0, `LWL ${i}`);
    assert.equal(at('LWR', off, { b }).r[5], le([...mem.slice(i, w + 4), ...old.slice(4 - n)]) | 0, `LWR ${i}`);
    const after = (name) => { const cpu = at(name, off, { b }); return Array.from({ length: 8 }, (_, k) => cpu.bus.read((DATA + k) & 0x1fffffff, 1)); };
    const put = (from, list) => mem.map((x, k) => (k >= from && k < from + list.length ? list[k - from] : x));
    assert.deepEqual(after('SB'), put(i, old.slice(0, 1)));
    if (i % 2 === 0) assert.deepEqual(after('SH'), put(i, old.slice(0, 2)));
    if (i % 4 === 0) assert.deepEqual(after('SW'), put(i, old));
    assert.deepEqual(after('SWL'), put(w, old.slice(3 - n)), `SWL ${i}`);
    assert.deepEqual(after('SWR'), put(i, old.slice(0, 4 - n)), `SWR ${i}`);
  }
  // an unaligned word by the pair a compiler writes: LWR at its first byte, LWL at its last
  const cpu = cpuWith({ [AT]: bytes32([m32('LWR', { s: 4, t: 5, i: 1 }), m32('LWL', { s: 4, t: 5, i: 4 })]), [DATA]: mem });
  cpu.r[4] = DATA;
  assert.equal(steps(cpu, 2).r[5], le(mem.slice(1, 5)) | 0);
});

test('#5506 LL and SC: the store done while the link holds, not after an ERET nor twice', () => {
  const prog = [m32('LL', { s: 4, t: 5 }), m32('ADDIU', { s: 5, t: 5, i: 1 }), m32('SC', { s: 4, t: 5 }), m32('ADDIU', { t: 6, i: 9 }), m32('SC', { s: 4, t: 6 })];
  const cpu = cpuWith({ [AT]: bytes32(prog), [DATA]: bytes32([41]) });
  cpu.r[4] = DATA;
  steps(cpu, 5);
  assert.deepEqual([word(cpu, DATA), cpu.r[5], cpu.r[6]], [42, 1, 0]);
  const cut = cpuWith({ [AT]: bytes32([prog[0], m32('ERET'), m32('SC', { s: 4, t: 5 })]), [DATA]: bytes32([41]) }, { status: 2 });
  cut.r[4] = DATA; cut.cp0.epc = AT + 8;
  steps(cut, 3);
  assert.deepEqual([word(cut, DATA), cut.r[5]], [41, 0]);
});

const TAKEN = {
  BEQ: (a, b) => a === b, BNE: (a, b) => a !== b, BLEZ: (a) => a <= 0, BGTZ: (a) => a > 0, BLTZ: (a) => a < 0, BGEZ: (a) => a >= 0, BLTZAL: (a) => a < 0, BGEZAL: (a) => a >= 0,
};
test('#5506 the branches: the delay slot always run, a likely one\'s only when it is taken; the links', () => {
  const fields = (name) => (/^B(EQ|NE)/.test(name) ? { s: 4, t: 5 } : { s: 4 });
  for (const base of Object.keys(TAKEN)) for (const [a, b] of [[0, 0], [1, 1], [-1, 1], [5, -5], [-0x80000000, 0], [0x7fffffff, 0]]) for (const name of [base, `${base}L`]) {
    const yes = TAKEN[base](a, b), back = m32('ADDIU', { s: 2, t: 2, i: 1 });
    const cpu = cpuWith({ [AT]: bytes32([m32(name, { ...fields(name), i: 4 }), back]) });
    cpu.r[4] = a; cpu.r[5] = b;
    steps(cpu, yes || name === base ? 2 : 1);
    assert.deepEqual([cpu.pc, cpu.r[2]], [yes ? AT + 20 : AT + 8, yes || name === base ? 1 : 0], `${name} ${a} ${b}`);
    assert.equal(cpu.r[31] >>> 0, /AL/.test(name) ? AT + 8 : 0, name);
  }
  const back = cpuWith({ [AT]: bytes32([m32('BEQ', { i: 0xffff }), 0]) });
  assert.equal(steps(back, 2).pc, AT, 'an offset of -1: itself');
});

test('#5506 the jumps: J, JAL, JALR, JR in the 256 MB of the delay slot; the slot of one runs before it', () => {
  const target = 0x80002000, j = (target >>> 2) & 0x3ffffff;
  for (const [name, link] of [['J', 0], ['JAL', AT + 8]]) {
    const cpu = steps(cpuWith({ [AT]: bytes32([m32(name, { j }), m32('ADDIU', { t: 2, s: 31, i: 0 })]) }), 2);
    assert.deepEqual([cpu.pc, cpu.r[31] >>> 0, cpu.r[2] >>> 0], [target, link, link], name);
  }
  const cpu = cpuWith({ [AT]: bytes32([m32('JALR', { s: 4, d: 6 }), m32('LUI', { t: 4, i: 1 }), 0]), [target]: bytes32([m32('JR', { s: 6 }), m32('ADDIU', { t: 2, i: 7 })]) });
  cpu.r[4] = target;
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.r[6] >>> 0], [target, AT + 8], 'its register read before the slot changes it');
  steps(cpu, 2);
  assert.deepEqual([cpu.pc, cpu.r[2], cpu.log], [AT + 8, 7, []]);
  const twice = steps(cpuWith({ [AT]: bytes32([m32('J', { j }), m32('J', { j })]) }), 2);
  assert.deepEqual(texts(twice), ['warning: a branch or jump in the delay slot of another: what the device does is not defined']);
});

test('#5506 a program: the CRC-32 of a text, against one worked out here; the multiplier waited for', () => {
  const text = [...Buffer.from('Silinx PIC32')];
  // r4 the text, r5 its end, r2 the CRC, r6 the polynomial; a bit at a time, BNE's slot shifting
  const prog = [
    m32('ADDIU', { t: 2, i: 0xffff }), m32('LUI', { t: 6, i: 0xedb8 }), m32('ORI', { s: 6, t: 6, i: 0x8320 }),
    m32('LBU', { s: 4, t: 7 }), m32('ADDIU', { s: 4, t: 4, i: 1 }), m32('XOR', { d: 2, s: 2, t: 7 }), m32('ADDIU', { t: 8, i: 8 }),
    m32('ANDI', { s: 2, t: 9, i: 1 }), m32('SUBU', { d: 9, t: 9 }), m32('AND', { d: 9, s: 9, t: 6 }), m32('SRL', { d: 2, t: 2, a: 1 }), m32('ADDIU', { s: 8, t: 8, i: 0xffff }),
    m32('BNE', { s: 8, i: 0xfffa }), m32('XOR', { d: 2, s: 2, t: 9 }), m32('BNE', { s: 4, t: 5, i: 0xfff4 }), 0, m32('NOR', { d: 2, s: 2 }), m32('SDBBP'),
  ];
  const cpu = cpuWith({ [AT]: bytes32(prog), [DATA]: text }, { debug: true });
  cpu.r[4] = DATA; cpu.r[5] = DATA + text.length;
  cpu.run(1e5);
  let crc = 0xffffffffn;
  for (const c of text) { crc ^= B(c); for (let i = 0; i < 8; i++) crc = crc & 1n ? (crc >> 1n) ^ 0xedb88320n : crc >> 1n; }
  assert.deepEqual([cpu.r[2] >>> 0, cpu.halted, cpu.log], [Number(crc ^ 0xffffffffn), { reason: 'breakpoint', pc: AT + 4 * 17 }, []]);
  const cost = (name, a, b) => { const c = cpuWith({ [AT]: bytes32([m32(name, { s: 4, t: 5 }), m32('MFLO', { d: 2 })]) }); c.r[4] = a; c.r[5] = b; return steps(c, 2).cycles; };
  assert.deepEqual([cost('MULT', 9, 9), cost('MULT', 9, 0x10000)], [2, 3]);
  // the data sheet's latencies, by the dividend's bits
  assert.deepEqual([100, 30000, 8000000, 0x7fffffff, -1].map((a) => cost('DIVU', a, 3) - 1), [12, 19, 26, 33, 33]);
  assert.deepEqual([-100, -30000, -8000000, -0x80000000].map((a) => cost('DIV', a, 3) - 1), [12, 19, 26, 33]);
  const mul = (b) => { const c = cpuWith({ [AT]: bytes32([m32('MUL', { d: 2, s: 4, t: 5 })]) }); c.r[4] = 9; c.r[5] = b; return steps(c, 1).cycles; };
  assert.deepEqual([mul(9), mul(0x10000)], [2, 3]);
});

test('#5506 every instruction of the table is run by some word; the others are reserved', () => {
  // each table entry's word raises no "reserved instruction"
  for (const name of Object.keys(M32)) {
    if (name === 'DERET') continue;   // (outside debug mode it is one)
    const cpu = one(m32(name, name === 'EXT' || name === 'INS' ? { s: 4, t: 5 } : {}), {}, { debug: true });
    assert.ok(!cpu.log.some((e) => /no instruction/.test(e.text)), `${name}: ${texts(cpu)}`);
  }
  for (const w of [0xffffffff, 0xdc000000, 0x70000003, 0x00000005, 0x04040000, 0x42000002, 0x42000001, 0x7c000001, 0x0000002d]) {
    const cpu = one(w), x = `0x${w.toString(16).toUpperCase().padStart(8, '0')}`;
    assert.deepEqual([(cpu.cp0.cause >> 2) & 31, texts(cpu)], [10, [`warning: exception: ${x} is no instruction of the PIC32MX's`]], x);
  }
});
