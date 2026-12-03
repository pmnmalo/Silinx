// The Cortex-M emulator's data processing (#6647, packages/silinx-cortexm/src/thumb16.js, thumb32.js, alu.js): each
// instruction assembled by LLVM's assembler (@silinx/clang-arm), in its 16-bit and 32-bit encodings, run on operands
// across the edges (0, 1, the signed and unsigned limits, patterns) with the flags in and out, and checked against an
// independent reference: the results and the flags computed from the operands' integer values (BigInt), as the ARMv7-M
// ARM's instruction descriptions define them (N the sign, Z the zero, C the unsigned carry or no borrow, or the
// shifter's last bit out, V the signed overflow; the carry of a modified immediate its bit 31 when rotated).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, call } from './cortexm-lib.mjs';

const VALUES = [0, 1, 2, 0x7f, 0x80, 0xff, 0x7fff, 0x8000, 0xffff, 0x12345678, 0x7ffffffe, 0x7fffffff, 0x80000000,
  0x80000001, 0xa5a5a5a5, 0xfffffffe, 0xffffffff];
const FLAGS = [0, 0xf8000000, 0x20000000, 0x50000000];
const N = 8, Z = 4, C = 2, V = 1;

const B = (x) => BigInt.asUintN(32, BigInt(x));
const S = (x) => BigInt.asIntN(32, BigInt(x));
const u32 = (x) => Number(BigInt.asUintN(32, BigInt(x)));
const nz = (r) => ((r >>> 31) ? N : 0) | (r === 0 ? Z : 0);

// the references: [result, flags (NZCV, 4 bits)]; f the flags in
const add = (a, b, cin) => {
  const r = B(a) + B(b) + BigInt(cin), s = S(a) + S(b) + BigInt(cin);
  const v = u32(r);
  return [v, nz(v) | (r > 0xffffffffn ? C : 0) | (s > 0x7fffffffn || s < -0x80000000n ? V : 0)];
};
const sub = (a, b, cin) => {
  const r = B(a) - B(b) - BigInt(1 - cin), s = S(a) - S(b) - BigInt(1 - cin);
  const v = u32(r);
  return [v, nz(v) | (r >= 0n ? C : 0) | (s > 0x7fffffffn || s < -0x80000000n ? V : 0)];
};
const cIn = (f) => (f >>> 29) & 1;
const keepCV = (f) => (f >>> 28) & 3;
const logical = (v, f, carry = null) => [v >>> 0, nz(v >>> 0) | (carry === null ? (f >>> 28) & C : carry ? C : 0) | ((f >>> 28) & V)];
const lsl = (x, n) => [n >= 32 ? 0 : u32(B(x) << BigInt(n)), n === 0 ? null : n > 32 ? 0 : Number((B(x) >> BigInt(32 - n)) & 1n)];
const lsr = (x, n) => [n >= 32 ? 0 : x >>> n, n === 0 ? null : n > 32 ? 0 : Number((B(x) >> BigInt(n - 1)) & 1n)];
const asr = (x, n) => [u32(S(x) >> BigInt(Math.min(n, 32))), n === 0 ? null : Number((S(x) >> BigInt(Math.min(n, 32) - 1)) & 1n)];
const ror = (x, n) => {
  if (n === 0) return [x, null];
  const k = n % 32, r = k ? u32((B(x) >> BigInt(k)) | (B(x) << BigInt(32 - k))) : x;
  return [r, r >>> 31];
};
const flagsOf = (shifted, f, s = true) => (s ? logical(shifted[0], f, shifted[1]) : [shifted[0], f >>> 28]);
const imm = (v) => v >>> 0;

// each case: its instruction(s) (r0 = a, r1 = b, the flags set first), its reference, `flags: false` for the
// instructions that leave them (checked unchanged)
const CASES = {
  adds16: ['adds r0, r0, r1', (a, b) => add(a, b, 0)],
  adds32: ['adds.w r0, r0, r1', (a, b) => add(a, b, 0)],
  add32: ['add.w r0, r0, r1', (a, b, f) => [add(a, b, 0)[0], f >>> 28]],
  addsImm3: ['adds r0, r0, #7', (a) => add(a, 7, 0)],
  addsImm8: ['adds r0, #200', (a) => add(a, 200, 0)],
  addw: ['addw r0, r0, #4095', (a, b, f) => [u32(a + 4095), f >>> 28]],
  addsMod: ['adds.w r0, r0, #0x00ff00ff', (a) => add(a, 0xff00ff, 0)],
  adcs16: ['adcs r0, r1', (a, b, f) => add(a, b, cIn(f))],
  adcs32: ['adcs.w r0, r0, r1, lsl #1', (a, b, f) => add(a, u32(B(b) << 1n), cIn(f))],
  subs16: ['subs r0, r0, r1', (a, b) => sub(a, b, 1)],
  subs32: ['subs.w r0, r0, r1, asr #3', (a, b) => sub(a, asr(b, 3)[0], 1)],
  subsImm8: ['subs r0, #129', (a) => sub(a, 129, 1)],
  subw: ['subw r0, r0, #1234', (a, b, f) => [u32(a - 1234), f >>> 28]],
  sbcs16: ['sbcs r0, r1', (a, b, f) => sub(a, b, cIn(f))],
  sbcs32: ['sbcs r0, r0, #0x80000000', (a, b, f) => sub(a, 0x80000000, cIn(f))],
  rsbs16: ['rsbs r0, r0, #0', (a) => sub(0, a, 1)],
  rsbs32: ['rsbs.w r0, r0, r1', (a, b) => sub(b, a, 1)],
  cmp16: ['cmp r0, r1', (a, b) => [a, sub(a, b, 1)[1]]],
  cmpHigh: ['mov r8, r1\n  cmp r0, r8', (a, b) => [a, sub(a, b, 1)[1]]],
  cmpImm: ['cmp r0, #255', (a) => [a, sub(a, 255, 1)[1]]],
  cmn16: ['cmn r0, r1', (a, b) => [a, add(a, b, 0)[1]]],
  cmn32: ['cmn.w r0, #1', (a) => [a, add(a, 1, 0)[1]]],
  ands16: ['ands r0, r1', (a, b, f) => logical(a & b, f)],
  andsRot: ['ands.w r0, r0, #0xff000000', (a, b, f) => logical(a & 0xff000000, f, 1)],
  orrs16: ['orrs r0, r1', (a, b, f) => logical(a | b, f)],
  orrsRot: ['orrs.w r0, r0, #0x3fc', (a, b, f) => logical(a | 0x3fc, f, 0)],
  eors16: ['eors r0, r1', (a, b, f) => logical(a ^ b, f)],
  eorsShift: ['eors.w r0, r0, r1, ror #7', (a, b, f) => { const [s, c] = ror(b, 7); return logical(a ^ s, f, c); }],
  bics16: ['bics r0, r1', (a, b, f) => logical(a & ~b, f)],
  bicsShift: ['bics.w r0, r0, r1, lsr #31', (a, b, f) => { const [s, c] = lsr(b, 31); return logical(a & ~s, f, c); }],
  orns: ['orns r0, r0, r1, lsl #4', (a, b, f) => { const [s, c] = lsl(b, 4); return logical(a | ~s, f, c); }],
  mvns16: ['mvns r0, r1', (a, b, f) => logical(~b, f)],
  mvnsImm: ['mvns.w r0, #0x55', (a, b, f) => logical(~0x55, f)],
  movsPattern: ['movs.w r0, #0xab00ab00', (a, b, f) => logical(0xab00ab00, f)],
  movw: ['movw r0, #0xbeef\n  movt r0, #0xdead', (a, b, f) => [0xdeadbeef, f >>> 28]],
  movt: ['movt r0, #0x1234', (a, b, f) => [u32((0x1234 << 16) | (a & 0xffff)), f >>> 28]],
  tst16: ['tst r0, r1', (a, b, f) => [a, logical(a & b, f)[1]]],
  teq: ['teq.w r0, r1, asr #1', (a, b, f) => { const [s, c] = asr(b, 1); return [a, logical(a ^ s, f, c)[1]]; }],
  tstImm: ['tst.w r0, #0x80000000', (a, b, f) => [a, logical(a & 0x80000000, f, 1)[1]]],
  lslsImm0: ['lsls r0, r1, #0', (a, b, f) => flagsOf(lsl(b, 0), f)],
  lslsImm1: ['lsls r0, r1, #1', (a, b, f) => flagsOf(lsl(b, 1), f)],
  lslsImm31: ['lsls r0, r1, #31', (a, b, f) => flagsOf(lsl(b, 31), f)],
  lsrsImm1: ['lsrs r0, r1, #1', (a, b, f) => flagsOf(lsr(b, 1), f)],
  lsrsImm32: ['lsrs r0, r1, #32', (a, b, f) => flagsOf(lsr(b, 32), f)],
  asrsImm5: ['asrs r0, r1, #5', (a, b, f) => flagsOf(asr(b, 5), f)],
  asrsImm32: ['asrs r0, r1, #32', (a, b, f) => flagsOf(asr(b, 32), f)],
  rorsImm: ['rors.w r0, r1, #13', (a, b, f) => flagsOf(ror(b, 13), f)],
  rrxs: ['rrxs r0, r1', (a, b, f) => logical(u32((BigInt(cIn(f)) << 31n) | (B(b) >> 1n)), f, b & 1)],
  lslsReg: ['lsls r0, r1', (a, b, f) => flagsOf(lsl(a, b & 0xff), f)],
  lsrsReg: ['lsrs r0, r1', (a, b, f) => flagsOf(lsr(a, b & 0xff), f)],
  asrsReg: ['asrs r0, r1', (a, b, f) => flagsOf(asr(a, b & 0xff), f)],
  rorsReg: ['rors r0, r1', (a, b, f) => flagsOf(ror(a, b & 0xff), f)],
  lslReg32: ['lsl.w r0, r0, r1', (a, b, f) => flagsOf(lsl(a, b & 0xff), f, false)],
  asrsReg32: ['asrs.w r0, r0, r1', (a, b, f) => flagsOf(asr(a, b & 0xff), f)],
  muls16: ['muls r0, r1, r0', (a, b, f) => { const v = u32(B(a) * B(b)); return [v, nz(v) | keepCV(f)]; }],
  mul32: ['mul r0, r0, r1', (a, b, f) => [u32(B(a) * B(b)), f >>> 28]],
  mla: ['mla r0, r0, r1, r1', (a, b, f) => [u32(B(a) * B(b) + B(b)), f >>> 28]],
  mls: ['mls r0, r0, r1, r1', (a, b, f) => [u32(B(b) - B(a) * B(b)), f >>> 28]],
  udiv: ['udiv r0, r0, r1', (a, b, f) => [b ? Math.floor(a / b) : 0, f >>> 28]],
  sdiv: ['sdiv r0, r0, r1', (a, b, f) => [b ? u32(S(a) / S(b)) : 0, f >>> 28]],
  clz: ['clz r0, r1', (a, b, f) => [b ? 31 - Math.floor(Math.log2(b)) : 32, f >>> 28]],
  rbit: ['rbit r0, r1', (a, b, f) => [parseInt(b.toString(2).padStart(32, '0').split('').reverse().join(''), 2), f >>> 28]],
  rev: ['rev r0, r1', (a, b, f) => [u32(BigInt(`0x${b.toString(16).padStart(8, '0').match(/../g).reverse().join('')}`)), f >>> 28]],
  rev16: ['rev16.w r0, r1', (a, b, f) => [u32(((b & 0xff00ff) << 8) | ((b >>> 8) & 0xff00ff)), f >>> 28]],
  revsh: ['revsh r0, r1', (a, b, f) => [u32(BigInt.asIntN(16, BigInt(((b & 0xff) << 8) | ((b >>> 8) & 0xff)))), f >>> 28]],
  sxtb: ['sxtb r0, r1', (a, b, f) => [u32(BigInt.asIntN(8, BigInt(b))), f >>> 28]],
  sxthRor: ['sxth.w r0, r1, ror #8', (a, b, f) => [u32(BigInt.asIntN(16, BigInt(ror(b, 8)[0]))), f >>> 28]],
  uxtb: ['uxtb r0, r1', (a, b, f) => [b & 0xff, f >>> 28]],
  uxthRor: ['uxth.w r0, r1, ror #16', (a, b, f) => [b >>> 16, f >>> 28]],
  ubfx: ['ubfx r0, r1, #4, #8', (a, b, f) => [(b >>> 4) & 0xff, f >>> 28]],
  sbfx: ['sbfx r0, r1, #3, #12', (a, b, f) => [u32(BigInt.asIntN(12, BigInt(b >>> 3))), f >>> 28]],
  sbfxWhole: ['sbfx r0, r1, #0, #32', (a, b, f) => [b, f >>> 28]],
  bfi: ['bfi r0, r1, #8, #5', (a, b, f) => [u32((a & ~(0x1f << 8)) | ((b & 0x1f) << 8)), f >>> 28]],
  bfc: ['bfc r0, #4, #12', (a, b, f) => [u32(a & ~(0xfff << 4)), f >>> 28]],
  bfiWhole: ['bfi r0, r1, #0, #32', (a, b, f) => [b, f >>> 28]],
};

// SSAT and USAT read Q too (APSR bit 27)
const SAT = {
  ssat: ['ssat r0, #8, r1', (b) => { const s = Number(S(b)); return [Math.max(-128, Math.min(127, s)), s > 127 || s < -128]; }],
  ssatAsr: ['ssat r0, #16, r1, asr #4', (b) => { const s = Number(S(b) >> 4n); return [Math.max(-32768, Math.min(32767, s)), s > 32767 || s < -32768]; }],
  usat: ['usat r0, #8, r1', (b) => { const s = Number(S(b)); return [Math.max(0, Math.min(255, s)), s > 255 || s < 0]; }],
  usatLsl: ['usat r0, #31, r1, lsl #1', (b) => { const s = Number(S(BigInt(b) << 1n)); return [Math.max(0, Math.min(0x7fffffff, s)), s > 0x7fffffff || s < 0]; }],
};

// the long multiplies: r0 the low word, r1 the high
const LONG = {
  umull: ['umull r0, r1, r0, r1', (a, b) => B(a) * B(b)],
  smull: ['smull r0, r1, r0, r1', (a, b) => S(a) * S(b)],
  umlal: ['mov r2, r0\n  mov r3, r1\n  umlal r2, r3, r0, r1\n  mov r0, r2\n  mov r1, r3', (a, b) => B(a) * B(b) + ((B(b) << 32n) | B(a))],
  smlal: ['mov r2, r0\n  mov r3, r1\n  smlal r2, r3, r0, r1\n  mov r0, r2\n  mov r1, r3', (a, b) => S(a) * S(b) + BigInt.asIntN(64, (B(b) << 32n) | B(a))],
};

const fn = (name, body, tail) => `
  .thumb_func
  .global ${name}
${name}:
  ${body}
  ${tail}
  bx lr
`;
const ASM = [
  ...Object.entries(CASES).map(([k, [body]]) => fn(`t_${k}`, `msr apsr_nzcvq, r2\n  ${body}`, 'mrs r1, apsr')),
  ...Object.entries(SAT).map(([k, [body]]) => fn(`s_${k}`, `msr apsr_nzcvq, r2\n  ${body}`, 'mrs r1, apsr')),
  ...Object.entries(LONG).map(([k, [body]]) => fn(`l_${k}`, body, '')),
].join('');

const hex = (v) => `0x${(v >>> 0).toString(16)}`;

for (const core of ['stm32f103c8', 'stm32f401re']) {
  test(`#6647 data processing on the ${core}'s core: each instruction's result and flags against the reference`, async () => {
    const mcu = await load({ asm: ASM, part: core });
    const bad = [];
    for (const [k, [body, ref]] of Object.entries(CASES)) {
      for (const a of VALUES) for (const b of VALUES) for (const f of FLAGS) {
        if (/div/.test(k) && f) continue;
        const cpu = call(mcu, `t_${k}`, [a, b, f]);
        const [r, flags] = ref(a, b, f);
        const got = [cpu.r[0], cpu.r[1] >>> 28];
        if (got[0] !== (r >>> 0) || got[1] !== flags || ((cpu.r[1] >>> 27) & 1) !== ((f >>> 27) & 1)) {
          bad.push(`${body.replace(/\n\s*/g, '; ')} a=${hex(a)} b=${hex(b)} f=${hex(f)}: ${hex(got[0])} ${got[1].toString(2)} (${hex(r)} ${flags.toString(2)})`);
        }
      }
    }
    assert.deepEqual(bad.slice(0, 20), []);
  });

  test(`#6647 SSAT, USAT on the ${core}'s core: the saturated value and Q set (sticky) when it saturates`, async () => {
    const mcu = await load({ asm: ASM, part: core });
    for (const [k, [body, ref]] of Object.entries(SAT)) {
      for (const b of VALUES) for (const q of [0, 0x08000000]) {
        const cpu = call(mcu, `s_${k}`, [0, b, q]);
        const [r, sat] = ref(b);
        assert.equal(cpu.r[0], r >>> 0, `${body} ${hex(b)}`);
        assert.equal((cpu.r[1] >>> 27) & 1, sat || q ? 1 : 0, `${body} ${hex(b)} Q`);
      }
    }
  });

  test(`#6647 UMULL, SMULL, UMLAL, SMLAL on the ${core}'s core: the 64-bit products`, async () => {
    const mcu = await load({ asm: ASM, part: core });
    for (const [k, [body, ref]] of Object.entries(LONG)) {
      for (const a of VALUES) for (const b of VALUES) {
        const cpu = call(mcu, `l_${k}`, [a, b]);
        const p = BigInt.asUintN(64, ref(a, b));
        assert.deepEqual([cpu.r[0], cpu.r[1]], [Number(p & 0xffffffffn), Number(p >> 32n)], `${k} ${hex(a)} ${hex(b)}`);
      }
    }
  });
}

test('#6647 the instructions\' encodings: 16-bit where LLVM chose them, 32-bit with .w', async () => {
  const mcu = await load({ asm: ASM });
  const hw = (name) => mcu.bus.read((mcu.sym(name) & ~1) + 4, 2);   // after the MSR
  assert.ok(hw('t_adds16') < 0xe800, 'ADDS r0, r0, r1: 16-bit');
  assert.ok(hw('t_adds32') >= 0xe800, 'ADDS.W: 32-bit');
  assert.ok(hw('t_lslsImm1') < 0xe800 && hw('t_rorsImm') >= 0xe800);
});
