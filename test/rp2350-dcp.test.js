// The RP2350's double-precision coprocessor (#11444; packages/silinx-cortexm/src/rp2350-dcp.js; the RP2350 datasheet's
// 3.6.2): the Pico SDK's own sequences of its instructions (test/fixtures/pico-sdk-dcp), assembled by LLVM and run by the
// emulated core, against Node's doubles (IEEE 754, to nearest even; a denormal the coprocessor flushes to 0): the special
// values with each other, the edges of the range and of rounding, pseudorandom values; comparisons; conversions between
// doubles, floats and integers; the state saved and restored in the middle of a sequence; every instruction the SDK names
// run, nothing said; an encoding it has not, said, a UsageFault; a student's program on the Pico 2 in CircuitPython, whose
// powers use it, and in MicroPython (their firmware from the tests' shared folder, SILINX_RP2040_CACHE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, boot, RP2350_H } from './rp2350-lib.mjs';
import { loadRp2350, rp2350Contract } from '../core/bench-sim-rp2350-emu.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');

const read = (f) => fs.readFileSync(new URL(`./fixtures/pico-sdk-dcp/${f}`, import.meta.url), 'utf8');
const INSTR = read('dcp_instr.inc.S'), CANNED = read('dcp_canned.inc.S');
const N = 1024;   // the cases a run takes

// each function: a in r0:r1 (a float, an integer: r0), b in r2:r3 (a float: r2), its result in r0:r1
const S7 = 'r4,r5,r6,r7,r8,r9,r10', S5 = 'r4,r5,r6,r7,r8';
const SAVE = 'PXMD r4,r5\n PYMD r6,r7\n REFD r8,r9', RESTORE = 'WXMD r4,r5\n WYMD r6,r7\n WEFD r8,r9';
const OTHER = 'INIT\n movw r10, #0x1234\n dcp_dadd_m r10,r11,r10,r10,r12,r10';   // (another calculation, its operands of no matter)
const FUNCTIONS = {
  dadd: 'dcp_dadd_m r0,r1,r0,r1,r2,r3', dsub: 'dcp_dsub_m r0,r1,r0,r1,r2,r3',
  dmul: `dcp_dmul_m r0,r1,r0,r1,r2,r3,${S7}`, ddiv: `dcp_ddiv_m r0,r1,r0,r1,r2,r3,${S5}`, ddiv_fast: `dcp_ddiv_fast_m r0,r1,r0,r1,r2,r3,${S5}`,
  dsqrt: `dcp_dsqrt_m r0,r1,r0,r1,${S5}`, dsqrt_fast: `dcp_dsqrt_fast_m r0,r1,r0,r1,${S5}`,
  dcmp: 'dcp_dcmp_m r0,r0,r1,r2,r3', dclassify: 'dcp_dclassify_m r0,r0,r1',
  fadd: 'dcp_fadd_m r0,r0,r2', fsub: 'dcp_fsub_m r0,r0,r2', fmul: 'dcp_fmul_m r0,r0,r2,r4,r5',
  fdiv: 'dcp_fdiv_m r0,r0,r2,r4,r5,r6,r7', fdiv_fast: 'dcp_fdiv_fast_m r0,r0,r2,r4,r5,r6',
  fsqrt: 'dcp_fsqrt_m r0,r0,r4,r5,r6,r7', fsqrt_fast: 'dcp_fsqrt_fast_m r0,r0,r4,r5,r6,r7',
  fcmp: 'dcp_fcmp_m r0,r0,r2', fclassify: 'dcp_fclassify_m r0,r0', fxprod: 'dcp_fxprod_m r0,r1,r0,r2,r4,r5',
  f2d: 'dcp_float2double_m r0,r1,r0', d2f: 'dcp_double2float_m r0,r0,r1',
  i2d: 'dcp_int2double_m r0,r1,r0', u2d: 'dcp_uint2double_m r0,r1,r0', i2f: 'dcp_int2float_m r0,r0', u2f: 'dcp_uint2float_m r0,r0',
  d2i: 'dcp_double2int_m r0,r0,r1', d2u: 'dcp_double2uint_m r0,r0,r1', d2i_r: 'dcp_double2int_r_m r0,r0,r1', d2u_r: 'dcp_double2uint_r_m r0,r0,r1',
  f2i: 'dcp_float2int_m r0,r0', f2u: 'dcp_float2uint_m r0,r0', f2i_r: 'dcp_float2int_r_m r0,r0', f2u_r: 'dcp_float2uint_r_m r0,r0',
  // the addition interrupted after each of its instructions, its state saved, another calculation done, its state restored
  ...Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`cut${k}`, ['WXUP r0,r1', 'WYUP r2,r3', 'ADD0', 'ADD1', 'NRDD'].map((x, i) => (i + 1 === k ? `${x}\n ${SAVE}\n ${OTHER}\n ${RESTORE}` : x)).join('\n ') + '\n RDDA r0,r1'])),
  // the additions of CP5, the Non-secure instance as Secure code sees it, CP4 in the middle of its own
  dadd5: `WXUP r0,r1\n WYUP r2,r3\n ${['mcrr p5,#1,r2,r3,c0', 'mcrr p5,#1,r2,r3,c1', 'cdp p5,#0,c0,c0,c1,#0', 'cdp p5,#1,c0,c0,c1,#0', 'cdp p5,#8,c0,c0,c0,#1', 'mrrc p5,#1,r4,r5,c0'].join('\n ')}\n ADD0\n ADD1\n NRDD\n RDDA r0,r1`,
};
const names = Object.keys(FUNCTIONS);
const ASM = `${INSTR}\n${CANNED}
${names.map((n) => `  .p2align 2\n  .thumb_func\n  .global f_${n}\nf_${n}:\n push {r4-r11,lr}\n push {r1}\n ldmia r0, {r0-r3}\n ${FUNCTIONS[n]}\n pop {r2}\n stmia r2, {r0,r1}\n pop {r4-r11,pc}\n  .ltorg`).join('\n')}
  .section .rodata.functions, "a"
  .p2align 2
  .global functions
functions:
${names.map((n) => `  .word f_${n}`).join('\n')}
`;
const C = `${RP2350_H}
typedef void fn(const uint32_t *in, uint32_t *out);
extern fn *const functions[];
uint32_t in[${N}][4], out[${N}][2];
volatile uint32_t count, which, ready;
int main(void) {
  REG(CPACR) |= 0xfu << 8;               /* CP4, CP5 */
  __asm volatile ("dsb\\n isb");
  ready = 1;
  for (;;) if (count) { for (uint32_t i = 0; i < count; i++) functions[which](in[i], out[i]); count = 0; }
}`;

let part;
/** Function `name` run on `cases` ([a, b] as [low, high] words each): its results' [low, high]. */
async function run(name, cases) {
  part ??= await (async () => { const soc = boot(await build({ c: C, asm: ASM })); for (let k = 1; !soc.bus.read(soc.sym('ready'), 4) && k < 100; k++) soc.runTo(k * 1e9); return soc; })();
  const at = Object.fromEntries(['in', 'out', 'count', 'which'].map((s) => [s, part.sym(s)])), results = [];
  for (let o = 0; o < cases.length; o += N) {
    const some = cases.slice(o, o + N);
    some.forEach((c, i) => c.flat().forEach((w, k) => part.bus.write(at.in + 16 * i + 4 * k, 4, w >>> 0)));
    part.bus.write(at.which, 4, names.indexOf(name));
    part.bus.write(at.count, 4, some.length);
    for (let k = 0; part.bus.read(at.count, 4) && k < 1000; k++) part.runTo(part.time + 1e8);
    assert.deepEqual([part.bus.read(at.count, 4), part.cpu.log.map((m) => m.message)], [0, []], name);
    some.forEach((_, i) => results.push([part.bus.read(at.out + 8 * i, 4) >>> 0, part.bus.read(at.out + 8 * i + 4, 4) >>> 0]));
  }
  return results;
}

const view = new DataView(new ArrayBuffer(8));
const words = (x) => { view.setFloat64(0, x); return [view.getUint32(4), view.getUint32(0)]; };
const number = ([lo, hi]) => { view.setUint32(0, hi); view.setUint32(4, lo); return view.getFloat64(0); };
const word = (x) => { view.setFloat32(0, x); return [view.getUint32(0), 0]; };
const float = ([v]) => { view.setUint32(0, v); return view.getFloat32(0); };
const flush = (x) => (Math.abs(x) < 2 ** -1022 ? (Object.is(Math.sign(x), -0) || x < 0 ? -0 : 0) : x);
const flushF = (x) => (Math.abs(x) < 2 ** -126 ? (Object.is(Math.sign(x), -0) || x < 0 ? -0 : 0) : x);
const f32 = Math.fround;
// a product's or a quotient's: the part rounds to 53 (24) bits, then flushes a denormal; Node rounds a denormal to fewer, and
// so may reach the least normal value where the part gives 0: seen by the same operation 2^64 times greater
const least = (r, greater, min) => (Math.abs(r) === min && Math.abs(greater()) < min * 2 ** 64 ? r * 0 : r);
const multiply = (a, b) => least(a * b, () => (Math.abs(a) < Math.abs(b) ? a * 2 ** 64 * b : b * 2 ** 64 * a), 2 ** -1022);
const divide = (a, b) => least(a / b, () => (a * 2 ** 64) / b, 2 ** -1022);
const single = (x) => least(f32(x), () => f32(x * 2 ** 64), 2 ** -126);

// a sequence of 32-bit values, always the same (xorshift32)
let seed = 0x2545f491;
const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
const MAX = Number.MAX_VALUE, MIN = 2 ** -1022, EPS = Number.EPSILON;
const EDGES = [0, 1, 2, 3, 0.5, 1 + EPS, 1 - EPS / 2, 1.5, 2 - EPS, 10, 0.1, 1 / 3, 2 ** 52, 2 ** 52 + 1, 2 ** 53 - 1, 2 ** 53, 2 ** 53 + 2, 2 ** -53, 2 ** -54, MIN, MIN * (1 + EPS), MIN / 2, 5e-324, MAX, MAX / 2, 2 ** 1023, 1e300, 1e-300, Math.PI, Infinity, NaN]
  .flatMap((x) => (Number.isNaN(x) ? [x] : [x, -x]));
const EDGES_F = [0, 1, 2, 3, 0.5, 1 + 2 ** -23, 1 - 2 ** -24, 2 - 2 ** -23, f32(0.1), f32(1 / 3), 2 ** 23, 2 ** 24 - 1, 2 ** 24, 2 ** -24, 2 ** -25, 2 ** -126, 2 ** -127, 2 ** -149, f32(3.4028234663852886e38), 2 ** 127, f32(1e30), f32(1e-30), f32(Math.PI), Infinity, NaN]
  .flatMap((x) => (Number.isNaN(x) ? [x] : [x, -x]));
const pairs = (edges) => edges.flatMap((a) => edges.map((b) => [a, b]));
// doubles of any exponent; of exponents near each other (alignments, cancellations), few bits of mantissa in some (ties)
const anyDouble = () => number([random(), random()]);
const near = () => { const few = random() & 1; return number([few ? 0 : random(), ((random() & 0x800fffff) | ((1023 - 30 + (random() % 60)) << 20)) & (few ? 0xffff0000 : -1)]); };
const anyFloat = () => float([random()]);
const nearF = () => float([((random() & 0x807fffff) | ((127 - 14 + (random() % 28)) << 23)) & (random() & 1 ? 0xffff8000 : -1)]);
const some = (n, ...makers) => Array.from({ length: n }, (_, i) => { const make = makers[i % makers.length]; return [make(), make()]; });

/** The results of `name` on `cases` (pairs of numbers) as `make` writes and `as` reads them, against `reference`'s; `to` writes a number. */
async function check(name, cases, to, as, reference) {
  const got = await run(name, cases.map(([a, b]) => [to(a), to(b)])), wrong = [];
  got.forEach((g, i) => { const r = reference(...cases[i]), v = as(g); if (!Object.is(v, r)) wrong.push(`${name}(${cases[i].join(', ')}) = ${v}, not ${r}`); });
  assert.deepEqual([wrong.length, wrong.slice(0, 5)], [0, []]);
  return got;
}

test('#11444 the double-precision coprocessor: add, subtract, multiply, divide and square root of doubles as Node\'s, the special values and the edges too', async () => {
  const cases = [...pairs(EDGES), ...some(20000, anyDouble, near)], D = (f) => (a, b) => flush(f(flush(a), flush(b)));
  await check('dadd', cases, words, number, D((a, b) => a + b));
  await check('dsub', cases, words, number, D((a, b) => a - b));
  await check('dmul', cases, words, number, D(multiply));
  await check('ddiv', cases, words, number, D(divide));
  await check('dsqrt', cases, words, number, D((a) => Math.sqrt(a)));
  // (a value the same as itself, and its neighbour's: x - x is +0; the bits lost in an alignment)
  const close = some(4000, near).map(([a]) => [a, number([words(a)[0] ^ (random() & 3), words(a)[1]])]);
  await check('dsub', close, words, number, D((a, b) => a - b));
  await check('ddiv', close, words, number, D(divide));
  // (squares: exact roots, and their neighbours, the nearest to a tie)
  const squares = some(4000, () => 1 + (random() % 2 ** 26)).flatMap(([a]) => [[a * a, 0], [a * a + 1, 0], [a * a - 1, 0]]);
  await check('dsqrt', squares, words, number, D((a) => Math.sqrt(a)));
  // (just past a power of 2, where the reciprocal root is the greatest, and before it)
  const powers = Array.from({ length: 53 }, (_, k) => [1 + 2 ** -k, 1 - 2 ** -k / 2, 2 + 2 ** (1 - k), 2 - 2 ** -k]).flat().flatMap((m) => [[m, m], [m * 2 ** 40, 3], [m * 2 ** -41, m]]);
  await check('dsqrt', powers, words, number, D((a) => Math.sqrt(a)));
  await check('ddiv', powers.flatMap(([a, b]) => [[a, b], [b, a], [1, a]]), words, number, D(divide));
  // (the NaN it makes)
  assert.deepEqual(await run('dadd', [[words(Infinity), words(-Infinity)]]), [[0, 0x7ff80000]]);
});

test('#11444 the fast division and square root: an exact result exact, another within one unit in the last place', async () => {
  const cases = [...pairs(EDGES), ...some(20000, anyDouble, near)];
  const ulps = (g, r) => { const [a, b] = [g, r].map((x) => { const [lo, hi] = words(x); return (BigInt(hi) << 32n) | BigInt(lo); }); return Number(a > b ? a - b : b - a); };
  for (const [name, f] of [['ddiv_fast', divide], ['dsqrt_fast', (a) => Math.sqrt(a)]]) {
    const got = (await run(name, cases.map((c) => c.map(words)))).map(number), wrong = [];
    got.forEach((g, i) => { const r = flush(f(...cases[i].map(flush))); if (!(Object.is(g, r) || ulps(g, r) <= 1)) wrong.push(`${name}(${cases[i].join(', ')}) = ${g}, not ${r}`); });
    assert.deepEqual(wrong.slice(0, 5), []);
  }
  const exact = some(4000, () => 1 + (random() % 2 ** 26));
  await check('ddiv_fast', exact.map(([a, b]) => [a * b, b]), words, number, (a, b) => a / b);
  await check('dsqrt_fast', exact.map(([a]) => [a * a, 0]), words, number, (a) => Math.sqrt(a));
});

test('#11444 single precision through the coprocessor: add, subtract, multiply, divide, square root as Node\'s floats; two floats\' product a double, exact', async () => {
  const cases = [...pairs(EDGES_F), ...some(20000, anyFloat, nearF)], F = (f) => (a, b) => flushF(single(f(flushF(a), flushF(b))));
  await check('fadd', cases, word, float, F((a, b) => a + b));
  await check('fsub', cases, word, float, F((a, b) => a - b));
  await check('fmul', cases, word, float, F((a, b) => a * b));
  await check('fdiv', cases, word, float, F((a, b) => a / b));
  await check('fsqrt', cases, word, float, F((a) => Math.sqrt(a)));
  await check('fxprod', cases, word, number, (a, b) => flushF(a) * flushF(b));
  const near1 = (g, r) => Object.is(g, r) || Math.abs(word(g)[0] - word(r)[0]) <= 1;
  for (const [name, f] of [['fdiv_fast', F((a, b) => a / b)], ['fsqrt_fast', F((a) => Math.sqrt(a))]]) {
    const got = (await run(name, cases.map((c) => c.map(word)))).map(float);
    assert.deepEqual(got.map((g, i) => (near1(g, f(...cases[i])) ? null : `${name}(${cases[i].join(', ')}) = ${g}`)).filter(Boolean).slice(0, 5), []);
  }
});

test('#11444 comparisons, N the engaged flag, Z equal, C greater or equal, V unordered; the classes: sign, zero, infinity, NaN', async () => {
  const flags = (to) => (a, b) => { const [x, y] = [to(a), to(b)]; return (0x8 | (Number.isNaN(x) || Number.isNaN(y) ? 1 : (x === y ? 4 : 0) | (x >= y ? 2 : 0))) * 2 ** 28; };
  const cls = (to) => (a) => { const x = to(a); return Number.isNaN(x) ? null : ((x < 0 || Object.is(x, -0) ? 8 : 0) | (x === 0 ? 4 : 0) | (Math.abs(x) === Infinity ? 2 : 0)) * 2 ** 28; };
  const doubles = [...pairs(EDGES), ...some(5000, anyDouble, near)], floats = [...pairs(EDGES_F), ...some(5000, anyFloat, nearF)];
  await check('dcmp', doubles, words, ([v]) => v, flags(flush));
  await check('fcmp', floats, word, ([v]) => v, flags(flushF));
  await check('dclassify', doubles.filter(([a]) => !Number.isNaN(a)), words, ([v]) => v, cls(flush));
  await check('fclassify', floats.filter(([a]) => !Number.isNaN(a)), word, ([v]) => v, cls(flushF));
  assert.equal((await run('dclassify', [[[1, 0x7ff00000], [0, 0]]]))[0][0], 0x10000000, 'a NaN: V alone');
});

test('#11444 conversions: a float to a double and back, integers to both, both to integers, towards 0 and to nearest even, held at the integer\'s limits', async () => {
  const doubles = [...EDGES.map((a) => [a, 0]), ...some(10000, anyDouble, near)], floats = [...EDGES_F.map((a) => [a, 0]), ...some(10000, anyFloat, nearF)];
  await check('f2d', floats, word, number, (a) => flushF(a));
  await check('d2f', doubles, words, float, (a) => flushF(single(flush(a))));
  const ints = [0, 1, 2, 3, 0x7fffffff, 0x80000000, 0x80000001, 0xffffffff, 0x01000001, 0x01000003, 0xfffffeff, ...some(5000, random).flat()].map((v) => [v, 0]);
  const int = (v) => [v, 0];
  await check('i2d', ints, int, number, (v) => v | 0);
  await check('u2d', ints, int, number, (v) => v);
  await check('i2f', ints, int, float, (v) => f32(v | 0));
  await check('u2f', ints, int, float, (v) => f32(v));
  const even = (x) => { const f = Math.floor(x), d = x - f; return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f; };
  const to = (round, min, max) => (x) => (Number.isNaN(x) ? 0 : Math.min(max, Math.max(min, round(x)))) >>> 0;
  const halves = [0.5, 1.5, 2.5, 0.49999999999999994, 1 - EPS, 1e-300, 2 ** 31, 2 ** 31 - 0.5, 2 ** 31 - 1, 2 ** 31 + 0.5, 2 ** 31 + 1, 2 ** 32, 2 ** 32 - 0.5, 2 ** 32 - 1.5, 2 ** 40, 2 ** 60, 1e300, ...some(4000, () => (random() | 0) / 8).flat(), ...some(1000, () => random() / 2).flat()];
  const real = [...doubles, ...halves.flatMap((x) => [[x, 0], [-x, 0]])], singles = [...floats, ...halves.flatMap((x) => [[f32(x), 0], [f32(-x), 0]])];
  for (const [cases, from, w] of [[real, 'd', words], [singles, 'f', word]]) {
    await check(`${from}2i`, cases, w, ([v]) => v, to(Math.trunc, -(2 ** 31), 2 ** 31 - 1));
    await check(`${from}2u`, cases, w, ([v]) => v, to(Math.trunc, 0, 2 ** 32 - 1));
    await check(`${from}2i_r`, cases, w, ([v]) => v, to(even, -(2 ** 31), 2 ** 31 - 1));
    await check(`${from}2u_r`, cases, w, ([v]) => v, to(even, 0, 2 ** 32 - 1));
  }
});

test('#11444 its state saved and restored in the middle of an addition, after each of its instructions; CP5 a state of its own', async () => {
  const cases = [...pairs(EDGES), ...some(1000, anyDouble, near)];
  for (const name of ['cut1', 'cut2', 'cut3', 'cut4', 'cut5', 'dadd5']) await check(name, cases, words, number, (a, b) => flush(flush(a) + flush(b)));
});

test('#11444 every instruction the Pico SDK names runs, a cycle, nothing said; the engaged flag set in a sequence, kept by a peek, cleared by its result', async () => {
  const macros = [...INSTR.matchAll(/^\.macro (\w+) ?(.*)$/gm)].map(([, name, args]) => [name, args.trim() ? args.trim().split(',') : []]);
  assert.equal(macros.length, 75);   // (the datasheet's 17 MCRR, 10 CDP, 24 MRC and MRRC and a peek of each)
  const line = ([name, args]) => `${name} ${args.map((a, i) => (a === 's' ? '3' : ['r4', 'r5'][i])).join(',')}`;
  const E = 'PCMP r6\n lsrs r6, r6, #31\n str r6, [r3], #4';   // (engaged, stored)
  const steps = ['INIT', 'WXUP r4,r5', 'WYUP r4,r5', 'ADD0', 'ADD1', 'PXMD r4,r5', 'PXMS r4,r5,0', 'NRDD', 'PDDA r4,r5', 'RDDA r4,r5', 'PXVD r4', 'WXYU r4,r5', 'RXVD r4', 'RXMS r4,r5,0', 'RCMP r4', 'WXMD r4,r5', 'RYMD r4,r5'];
  const asm = `${INSTR}
  .thumb_func
  .global all
all: push {r4-r7,lr}
  movs r4, #0
  movs r5, #0
 ldr r7, =0xe0001004
 ldr r2, [r7]
 ${macros.map(line).join('\n ')}
 ldr r3, [r7]
 subs r2, r3, r2
 str r2, [r0]
  pop {r4-r7,pc}
  .thumb_func
  .global engaged
engaged: push {r4-r7,lr}
  mov r3, r0
 ${steps.map((s) => `${s}\n ${E}`).join('\n ')}
  pop {r4-r7,pc}
  .ltorg`;
  const c = `${RP2350_H}
void all(uint32_t *), engaged(uint32_t *);
uint32_t took, seen[${steps.length}];
int main(void) { REG(CPACR) |= 3u << 8; REG(0xe000edfc) |= 1u << 24; REG(0xe0001000) |= 1; __asm volatile ("dsb\\n isb"); all(&took); engaged(seen); return 0; }`;
  const soc = boot(await build({ c, asm }));
  soc.runTo(5e9);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
  const cycles = soc.bus.read(soc.sym('took'), 4);
  assert.ok(cycles >= macros.length && cycles <= macros.length + 8, `${cycles} cycles, ${macros.length} instructions`);
  assert.deepEqual(steps.map((s, i) => `${s}: ${soc.bus.read(soc.sym('seen') + 4 * i, 4)}`), steps.map((s, i) => `${s}: ${[0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0][i]}`));
});

test('#11444 an encoding the coprocessor has not: said, a UsageFault', async () => {
  const soc = boot(await build({ c: `${RP2350_H}\nint main(void) { REG(CPACR) |= 3u << 8; __asm volatile ("dsb\\n isb\\n cdp p4, #5, c0, c0, c0, #0"); return 0; }` }));
  soc.runTo(5e9);
  const [said, fault, ...more] = soc.cpu.log.map((m) => m.message);
  assert.equal(said, "the double-precision coprocessor's (DCP, CP4) instruction 0xEE50 0x0400 does not exist");
  assert.match(fault, /^UsageFault at 0x100[0-9A-F]{5}: an instruction CP4 has not 0xEE50 0x0400$/);
  assert.deepEqual(more, []);
});

test('#11444 regression: powers and functions on the Pico 2, in CircuitPython (2**0.5 stopped it) and in MicroPython: their values, nothing said', { timeout: 300000 }, async () => {
  await import('../server/rp2040-firmware.js');
  await loadRp2350(['circuitpython', 'micropython']);
  const values = { '2**0.5': Math.SQRT2, '10**-3.5': 10 ** -3.5, '7**1.5': 7 ** 1.5, 'math.sqrt(2)': Math.SQRT2, 'math.exp(1)': Math.E, 'math.log(10)': Math.LN10, 'math.sin(1)': Math.sin(1), 'math.pow(3, 0.25)': 3 ** 0.25 };
  const data = `import math\nfor v in (${Object.keys(values).join(', ')}):\n    print("=", v)\nprint("END")\n`;
  for (const [runtime, name] of [['circuitpython', 'pico/code.py'], ['micropython', 'pico/main.py']]) {
    const n = rp2350Contract({ board: 'pico2', runtime, program: { name, data } }), text = () => String.fromCharCode(...n.engine.received.map((b) => b.byte));
    for (let t = 1; !/END\r\n/.test(text()) && t <= 50; t++) n.run(t * 1e10);
    const got = [...text().matchAll(/^= (\S+)\r$/gm)].map((m) => Number(m[1]));
    assert.equal(got.length, Object.keys(values).length, `${runtime}: ${text()}`);
    Object.entries(values).forEach(([e, v], i) => assert.ok(Math.abs(got[i] / v - 1) < 1e-6, `${runtime}: ${e} = ${got[i]}, not ${v}`));   // (their floats are single precision)
    assert.deepEqual(n.messages(), [], runtime);
  }
});
