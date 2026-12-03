// The Cortex-M4's DSP instructions in the emulator (#6647, phase 3; packages/silinx-cortexm/src/dsp.js): each one
// assembled by LLVM's assembler (@silinx/clang-arm) for the Cortex-M4, run on operands across the edges with GE and Q
// in and out, and checked against a reference written here from the ARMv7-M ARM's descriptions (each lane's integer
// value, its GE bit, its saturation; the multiplies' products in BigInt); on the Cortex-M3 the same instruction is an
// undefined instruction, said as such.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, call } from './cortexm-lib.mjs';

const VALUES = [0, 1, 0x7fff7fff, 0x80008000, 0xffffffff, 0x12345678, 0x80017ffe, 0x7f80ff01, 0x00ff00ff, 0xa5a55a5a, 0x00010000, 0xfffe0002];
const s16 = (x, i) => ((x >>> (16 * i)) << 16) >> 16, u16 = (x, i) => (x >>> (16 * i)) & 0xffff;
const s8 = (x, i) => ((x >>> (8 * i)) << 24) >> 24, u8 = (x, i) => (x >>> (8 * i)) & 0xff;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A parallel instruction's reference: lanes of `w` bits, `pair(a lanes, b lanes)` the lanes' raw results, `kind`
 *  S | U (GE set: from `ge(i, raw)`), Q | UQ (saturated), SH | UH (halved). Returns [result, GE or null]. */
function lanes(a, b, w, kind, pair) {
  const signed = !kind.startsWith('U');
  const get = (x, i) => (w === 16 ? (signed ? s16 : u16) : (signed ? s8 : u8))(x, i);
  const n = 32 / w, A = [], B = [];
  for (let i = 0; i < n; i++) { A.push(get(a, i)); B.push(get(b, i)); }
  const raw = pair(A, B);   // [[value, isAddition], …]
  let r = 0, ge = 0;
  raw.forEach(([v, add], i) => {
    let x = v;
    if (kind === 'Q') x = clamp(v, -(2 ** (w - 1)), 2 ** (w - 1) - 1);
    if (kind === 'UQ') x = clamp(v, 0, 2 ** w - 1);
    if (kind === 'SH' || kind === 'UH') x = Math.floor(v / 2);
    if (kind === 'S' && v >= 0) ge |= (w === 16 ? 3 : 1) << (w === 16 ? 2 * i : i);
    if (kind === 'U' && (add ? v >= 2 ** w : v >= 0)) ge |= (w === 16 ? 3 : 1) << (w === 16 ? 2 * i : i);
    r = (r | ((x & (2 ** w - 1)) * 2 ** (w * i))) >>> 0;
  });
  return [r, kind === 'S' || kind === 'U' ? ge : null];
}
const OPS = {
  ADD16: (A, B) => A.map((x, i) => [x + B[i], true]), SUB16: (A, B) => A.map((x, i) => [x - B[i], false]),
  ASX: (A, B) => [[A[0] - B[1], false], [A[1] + B[0], true]], SAX: (A, B) => [[A[0] + B[1], true], [A[1] - B[0], false]],
  ADD8: (A, B) => A.map((x, i) => [x + B[i], true]), SUB8: (A, B) => A.map((x, i) => [x - B[i], false]),
};
const PARALLEL = [];
for (const kind of ['S', 'Q', 'SH', 'U', 'UQ', 'UH']) for (const op of Object.keys(OPS)) PARALLEL.push([`${kind}${op}`, kind, op]);

const sat = (v, bits) => clamp(v, -(2 ** (bits - 1)), 2 ** (bits - 1) - 1);
const ror = (x, n) => (n ? ((x >>> n) | (x << (32 - n))) >>> 0 : x);
const B = BigInt, u32 = (x) => Number(BigInt.asUintN(32, B(x)));
// the others: [instruction, reference (a, b, c (Ra), ge) -> [result, Q set or not], …]
const OTHERS = {
  sel: ['sel r0, r0, r1', (a, b, c, ge) => { let r = 0; for (let i = 0; i < 4; i++) r |= ((ge >>> i) & 1 ? u8(a, i) : u8(b, i)) << (8 * i); return [r >>> 0, false]; }],
  qadd: ['qadd r0, r0, r1', (a, b) => { const v = (a | 0) + (b | 0); return [sat(v, 32) >>> 0, v !== sat(v, 32)]; }],
  qsub: ['qsub r0, r0, r1', (a, b) => { const v = (a | 0) - (b | 0); return [sat(v, 32) >>> 0, v !== sat(v, 32)]; }],
  qdadd: ['qdadd r0, r0, r1', (a, b) => { const d = 2 * (b | 0), ds = sat(d, 32), v = (a | 0) + ds; return [sat(v, 32) >>> 0, d !== ds || v !== sat(v, 32)]; }],
  qdsub: ['qdsub r0, r0, r1', (a, b) => { const d = 2 * (b | 0), ds = sat(d, 32), v = (a | 0) - ds; return [sat(v, 32) >>> 0, d !== ds || v !== sat(v, 32)]; }],
  sxtah: ['sxtah r0, r0, r1, ror #8', (a, b) => [u32((a | 0) + s16(ror(b, 8), 0)), false]],
  uxtab: ['uxtab r0, r0, r1, ror #16', (a, b) => [u32(a + u8(ror(b, 16), 0)), false]],
  sxtb16: ['sxtb16 r0, r1', (a, b) => [((s8(b, 0) & 0xffff) | ((s8(b, 2) & 0xffff) << 16)) >>> 0, false]],
  uxtb16: ['uxtb16 r0, r1, ror #24', (a, b) => { const x = ror(b, 24); return [(u8(x, 0) | (u8(x, 2) << 16)) >>> 0, false]; }],
  sxtab16: ['sxtab16 r0, r0, r1', (a, b) => [(((u16(a, 0) + s8(b, 0)) & 0xffff) | (((u16(a, 1) + s8(b, 2)) & 0xffff) << 16)) >>> 0, false]],
  uxtab16: ['uxtab16 r0, r0, r1, ror #8', (a, b) => { const x = ror(b, 8); return [(((u16(a, 0) + u8(x, 0)) & 0xffff) | (((u16(a, 1) + u8(x, 2)) & 0xffff) << 16)) >>> 0, false]; }],
  pkhbt: ['pkhbt r0, r0, r1, lsl #8', (a, b) => [((u32(b * 256) & 0xffff0000) | (a & 0xffff)) >>> 0, false]],
  pkhtb: ['pkhtb r0, r0, r1, asr #20', (a, b) => [((a & 0xffff0000) | (((b | 0) >> 20) & 0xffff)) >>> 0, false]],
  pkhtb32: ['pkhtb r0, r0, r1, asr #32', (a, b) => [((a & 0xffff0000) | ((b | 0) < 0 ? 0xffff : 0)) >>> 0, false]],
  ssat16: ['ssat16 r0, #9, r1', (a, b) => { const l = [s16(b, 0), s16(b, 1)].map((x) => sat(x, 9)); return [((l[0] & 0xffff) | ((l[1] & 0xffff) << 16)) >>> 0, l[0] !== s16(b, 0) || l[1] !== s16(b, 1)]; }],
  usat16: ['usat16 r0, #7, r1', (a, b) => { const l = [s16(b, 0), s16(b, 1)].map((x) => clamp(x, 0, 127)); return [(l[0] | (l[1] << 16)) >>> 0, l[0] !== s16(b, 0) || l[1] !== s16(b, 1)]; }],
  smulbt: ['smulbt r0, r0, r1', (a, b) => [u32(s16(a, 0) * s16(b, 1)), false]],
  smultt: ['smultt r0, r0, r1', (a, b) => [u32(s16(a, 1) * s16(b, 1)), false]],
  smlatb: ['smlatb r0, r0, r1, r2', (a, b, c) => { const v = s16(a, 1) * s16(b, 0) + (c | 0); return [u32(v), v !== (v | 0)]; }],
  smuad: ['smuad r0, r0, r1', (a, b) => { const v = s16(a, 0) * s16(b, 0) + s16(a, 1) * s16(b, 1); return [u32(v), v !== (v | 0)]; }],
  smuadx: ['smuadx r0, r0, r1', (a, b) => { const v = s16(a, 0) * s16(b, 1) + s16(a, 1) * s16(b, 0); return [u32(v), v !== (v | 0)]; }],
  smlad: ['smlad r0, r0, r1, r2', (a, b, c) => { const v = s16(a, 0) * s16(b, 0) + s16(a, 1) * s16(b, 1) + (c | 0); return [u32(v), v !== (v | 0)]; }],
  smusd: ['smusd r0, r0, r1', (a, b) => [u32(s16(a, 0) * s16(b, 0) - s16(a, 1) * s16(b, 1)), false]],
  smlsdx: ['smlsdx r0, r0, r1, r2', (a, b, c) => { const v = s16(a, 0) * s16(b, 1) - s16(a, 1) * s16(b, 0) + (c | 0); return [u32(v), v !== (v | 0)]; }],
  smulwb: ['smulwb r0, r0, r1', (a, b) => [u32(B.asIntN(64, B(a | 0) * B(s16(b, 0))) >> 16n), false]],
  smlawt: ['smlawt r0, r0, r1, r2', (a, b, c) => { const v = Number((B(a | 0) * B(s16(b, 1))) >> 16n) + (c | 0); return [u32(v), v !== (v | 0)]; }],
  smmul: ['smmul r0, r0, r1', (a, b) => [u32((B(a | 0) * B(b | 0)) >> 32n), false]],
  smmulr: ['smmulr r0, r0, r1', (a, b) => [u32((B(a | 0) * B(b | 0) + 0x80000000n) >> 32n), false]],
  smmla: ['smmla r0, r0, r1, r2', (a, b, c) => [u32(((B(c | 0) << 32n) + B(a | 0) * B(b | 0)) >> 32n), false]],
  smmlsr: ['smmlsr r0, r0, r1, r2', (a, b, c) => [u32(((B(c | 0) << 32n) - B(a | 0) * B(b | 0) + 0x80000000n) >> 32n), false]],
  usad8: ['usad8 r0, r0, r1', (a, b) => { let s = 0; for (let i = 0; i < 4; i++) s += Math.abs(u8(a, i) - u8(b, i)); return [s, false]; }],
  usada8: ['usada8 r0, r0, r1, r2', (a, b, c) => { let s = c; for (let i = 0; i < 4; i++) s += Math.abs(u8(a, i) - u8(b, i)); return [u32(s), false]; }],
};
// the long ones: RdLo r2, RdHi r3 in and out
const LONG = {
  smlalbb: ['smlalbb r2, r3, r0, r1', (a, b, acc) => acc + B(s16(a, 0) * s16(b, 0))],
  smlaltb: ['smlaltb r2, r3, r0, r1', (a, b, acc) => acc + B(s16(a, 1) * s16(b, 0))],
  smlald: ['smlald r2, r3, r0, r1', (a, b, acc) => acc + B(s16(a, 0) * s16(b, 0)) + B(s16(a, 1) * s16(b, 1))],
  smlsldx: ['smlsldx r2, r3, r0, r1', (a, b, acc) => acc + B(s16(a, 0) * s16(b, 1)) - B(s16(a, 1) * s16(b, 0))],
  umaal: ['umaal r2, r3, r0, r1', (a, b, acc) => B(a) * B(b) + (acc & 0xffffffffn) + (acc >> 32n)],
};

const fn = (name, body) => `\n  .thumb_func\n  .global ${name}\n${name}:\n  ${body}\n  bx lr\n`;
const ASM = [
  ...PARALLEL.map(([name]) => fn(`p_${name}`, `msr apsr_nzcvqg, r2\n  ${name.toLowerCase()} r0, r0, r1\n  mrs r1, apsr`)),
  ...Object.entries(OTHERS).map(([k, [body]]) => fn(`o_${k}`, `msr apsr_nzcvqg, r3\n  ${body}\n  mrs r1, apsr`)),
  ...Object.entries(LONG).map(([k, [body]]) => fn(`l_${k}`, `${body}\n  mov r0, r2\n  mov r1, r3`)),
].join('');
const hex = (v) => `0x${(v >>> 0).toString(16)}`;

test('#6647 the parallel additions and subtractions (S, Q, SH, U, UQ, UH × ADD16, SUB16, ASX, SAX, ADD8, SUB8): each lane and GE against the reference', async () => {
  const mcu = await load({ asm: ASM, part: 'stm32f401re' });
  const bad = [];
  for (const [name, kind, op] of PARALLEL) {
    for (const a of VALUES) for (const b of VALUES) {
      const cpu = call(mcu, `p_${name}`, [a, b, 0x000f0000]);
      const [r, ge] = lanes(a, b, op.endsWith('8') ? 8 : 16, kind, OPS[op]);
      const got = [cpu.r[0], (cpu.r[1] >>> 16) & 15];
      if (got[0] !== r || got[1] !== (ge ?? 15)) bad.push(`${name} ${hex(a)} ${hex(b)}: ${hex(got[0])} GE ${got[1]} (${hex(r)} ${ge ?? 15})`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

test('#6647 SEL, the saturating and extending ones, PKH, SSAT16, USAT16, the halfword multiplies: results and Q against the reference', async () => {
  const mcu = await load({ asm: ASM, part: 'stm32f401re' });
  const bad = [];
  for (const [k, [body, ref]] of Object.entries(OTHERS)) {
    for (const a of VALUES) for (const b of VALUES) for (const [c, ge] of [[0, 0b0101], [0x7fffffff, 0b1100], [0x80000000, 0b0011]]) {
      const cpu = call(mcu, `o_${k}`, [a, b, c, ge << 16]);
      const [r, q] = ref(a, b, c, ge);
      if (cpu.r[0] !== r || ((cpu.r[1] >>> 27) & 1) !== (q ? 1 : 0)) bad.push(`${body} ${hex(a)} ${hex(b)} ${hex(c)}: ${hex(cpu.r[0])} Q ${(cpu.r[1] >>> 27) & 1} (${hex(r)} ${q})`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

test('#6647 SMLALxy, SMLALD, SMLSLDX, UMAAL: the 64-bit accumulations against BigInt\'s', async () => {
  const mcu = await load({ asm: ASM, part: 'stm32f401re' });
  for (const [k, [body, ref]] of Object.entries(LONG)) {
    for (const a of VALUES) for (const b of VALUES) for (const acc of [0n, 0xffffffffn, 0x7fffffffffffffffn, 0x8000000000000001n]) {
      const cpu = call(mcu, `l_${k}`, [a, b, Number(acc & 0xffffffffn), Number(acc >> 32n)]);
      const want = BigInt.asUintN(64, ref(a, b, acc));
      assert.deepEqual([cpu.r[0], cpu.r[1]], [Number(want & 0xffffffffn), Number(want >> 32n)], `${body} ${hex(a)} ${hex(b)} ${acc}`);
    }
  }
});

test('#6647 a DSP instruction on the Cortex-M3: an undefined instruction, said', async () => {
  const mcu = await load({ asm: fn('dsp', '.inst.w 0xfa90f041'), part: 'stm32f103c8' });   // sadd16 r0, r0, r1
  assert.throws(() => call(mcu, 'dsp', [1, 2]), /did not return/);
  assert.match(mcu.cpu.log[0].message, /^UsageFault at 0x0800[0-9A-F]{4}: a DSP instruction, the Cortex-M4's \(none on the Cortex-M3\) 0xFA90 0xF041$/);
});
