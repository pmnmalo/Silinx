// The Cortex-A9 emulator's data instructions (#4690): every one, in every form of its second operand, on the edges and on
// random values, assembled by LLVM and compared with the architecture's pseudocode on unlimited integers
// (test/cortexa-model.mjs): the registers and all the flags, those it leaves too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, core, words } from './cortexa-lib.mjs';
import { OPS, S, alu, setNZ, shiftC } from './cortexa-model.mjs';

const FLAGS = ['n', 'z', 'c', 'v', 'q', 'ge'];

/** Each of `list` ([assembly, f(state)]) run `times` times on values of `seed`. */
async function check(list, { times = 60, seed = 1 } = {}) {
  const cpu = core(await build({ asm: `.global _start\n_start:\n${list.map(([t], i) => `t${i}: ${t}\n bkpt #0\n`).join('')}` }));
  const w = words(seed);
  for (const [i, [text, f]] of list.entries()) {
    const at = cpu.sym(`t${i}`);
    for (let k = 0; k < times; k++) {
      const r = Array.from({ length: 13 }, w), bits = w();
      if (/\br5$/.test(text) && k % 2) r[5] = (r[5] & ~255) | (w() % 40);   // (a shift by a register: often by less than 40)
      r[5] >>>= 0;
      const s = { r: [...r], n: bits & 1, z: (bits >> 1) & 1, c: (bits >> 2) & 1, v: (bits >> 3) & 1, q: (bits >> 4) & 1, ge: (bits >> 5) & 15 };
      r.forEach((v, j) => { cpu.r[j] = v; });
      for (const x of FLAGS) cpu.psr[x] = s[x];
      const before = `${text}, r0-r5 ${r.slice(0, 6).map((v) => v.toString(16)).join(' ')}, flags ${FLAGS.map((x) => s[x])}`;
      cpu.pc = cpu.next = at;
      cpu.halted = null;
      cpu.run(3);
      f(s);
      assert.equal(cpu.stopped, null, `${before}: ${cpu.stopped?.reason}`);
      assert.equal(cpu.halted?.pc, at + 4, before);
      assert.deepEqual([[...cpu.r.slice(0, 13)], FLAGS.map((x) => cpu.psr[x])], [s.r, FLAGS.map((x) => s[x])], before);
    }
  }
  assert.deepEqual(cpu.log, []);
}

// the second operands: [text, (state) -> [value, carry]]
const IMMEDIATES = [0, 1, 0xff, 0x100, 0x3fc, 0xff000000, 0xf000000f, 0x80000000, 0x40000000];
const SHIFTED = [['r3', (s) => [s.r[3], s.c]]];
for (const [t, ns] of [['lsl', [1, 13, 31]], ['lsr', [1, 13, 32]], ['asr', [1, 13, 32]], ['ror', [1, 13, 31]]]) for (const n of ns) SHIFTED.push([`r3, ${t} #${n}`, (s) => shiftC(s.r[3], t, n, s.c)]);
SHIFTED.push(['r3, rrx', (s) => shiftC(s.r[3], 'rrx', 1, s.c)]);
for (const t of ['lsl', 'lsr', 'asr', 'ror']) SHIFTED.push([`r3, ${t} r5`, (s) => shiftC(s.r[3], t, s.r[5] & 255, s.c)]);
// (an immediate rotated has its bit 31 as its carry, one that is not leaves it: ARMExpandImm_C)
const OPERANDS = [...IMMEDIATES.map((v) => [`#0x${v.toString(16)}`, (s) => [v, v < 256 ? s.c : v >>> 31]]), ...SHIFTED];

const dataOp = (op, sets, [text, operand]) => {
  const test = ['tst', 'teq', 'cmp', 'cmn'].includes(op), move = op === 'mov' || op === 'mvn';
  return [`${op}${sets && !test ? 's' : ''} ${test ? 'r2' : move ? 'r0' : 'r0, r2'}, ${text}`, (s) => {
    const [b, sc] = operand(s), { v, c, o } = alu(op, s.r[2], b, s.c, sc, s);
    if (!test) s.r[0] = Number(v);
    if (sets || test) { setNZ(s, v); s.c = c; s.v = o; }
  }];
};

for (const op of ['and', 'eor', 'sub', 'rsb', 'add', 'adc', 'sbc', 'rsc', 'tst', 'teq', 'cmp', 'cmn', 'orr', 'mov', 'bic', 'mvn']) {
  test(`#4690 ${op}, every second operand, its flags set and left`, async () => {
    // (MOV of an RRX, an LSR… is the assembler's too: the same instruction)
    await check([true, false].flatMap((sets) => OPERANDS.map((o) => dataOp(op, sets, o))), { times: 40, seed: op.charCodeAt(0) * 256 + op.charCodeAt(1) });
  });
}

test(`#4690 the multiplies, the media instructions, the saturating ones, the bit fields: ${OPS.length} of them`, async () => {
  await check(OPS, { times: 120, seed: 4690 });
});

test('#4690 the fifteen conditions, on the sixteen states of the flags', async () => {
  const HOLDS = { eq: (s) => s.z, ne: (s) => !s.z, cs: (s) => s.c, cc: (s) => !s.c, mi: (s) => s.n, pl: (s) => !s.n, vs: (s) => s.v, vc: (s) => !s.v,
    hi: (s) => s.c && !s.z, ls: (s) => !s.c || s.z, ge: (s) => s.n === s.v, lt: (s) => s.n !== s.v, gt: (s) => !s.z && s.n === s.v, le: (s) => s.z || s.n !== s.v, al: () => true };
  const cpu = core(await build({ asm: `.global _start\n_start:\n${Object.keys(HOLDS).map((c) => `${c}_: mov${c} r0, #1\n bkpt #0\n`).join('')}` }));
  for (const [c, holds] of Object.entries(HOLDS)) for (let k = 0; k < 16; k++) {
    const s = { n: k & 1, z: (k >> 1) & 1, c: (k >> 2) & 1, v: k >> 3 };
    Object.assign(cpu.psr, s);
    cpu.r[0] = 0; cpu.halted = null; cpu.pc = cpu.sym(`${c}_`);
    cpu.run(3);
    assert.equal(cpu.r[0], holds(s) ? 1 : 0, `${c} on ${JSON.stringify(s)}`);
  }
});

test('#4690 the model itself: known results of the manual\'s definitions', () => {
  const s = { r: [0, 0, 0x80000000, 0x80000000, 0], n: 0, z: 0, c: 0, v: 0, q: 0, ge: 0 };
  assert.deepEqual(alu('add', 0x7fffffff, 1, 0, 0, s), { v: 0x80000000n, c: 0, o: 1 });
  assert.deepEqual(alu('cmp', 5, 5, 0, 0, s), { v: 0n, c: 1, o: 0 });
  assert.deepEqual(shiftC(0x80000001, 'asr', 1, 0), [0xc0000000n, 1]);
  assert.equal(S(0xffffffff), -1n);
  OPS.find(([t]) => t === 'qadd r0, r2, r3')[1](s);
  assert.deepEqual([s.r[0], s.q], [0x80000000, 1]);
});
