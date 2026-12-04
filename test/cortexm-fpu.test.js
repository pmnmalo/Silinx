// The Cortex-M4F's FPU in the emulator (#6647, phase 3; packages/silinx-cortexm/src/fpu.js, fpu-exec.js, the
// exceptions' extended frame): its instructions assembled by LLVM's assembler (@silinx/clang-arm, the FPv4-SP), run on
// values across the edges (zeros of both signs, denormals, the largest float, infinities, quiet and signalling NaNs),
// their bits and FPSCR's flags checked against a reference written here from IEEE 754 and the ARMv7-M ARM (JavaScript's
// double, exact for +, - and × of floats, rounded by Math.fround; NaNs chosen and quietened as FPProcessNaNs does);
// the rounding modes, flush to zero, default NaN; the conversions (integers, fixed point, half precision); VCMP and
// VMRS APSR_nzcv; VLDM, VSTM, VPUSH, VPOP; C compiled for the hard-float ABI; an interrupt's extended frame (S0-S15 and
// FPSCR kept across it, EXC_RETURN 0xFFFFFFE9, the handler's FPSCR from FPDSCR); NOCP with the FPU off or on a Cortex-M3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, call } from './cortexm-lib.mjs';

const buf = new DataView(new ArrayBuffer(4));
const bits = (f) => { buf.setFloat32(0, f); return buf.getUint32(0); };
const float = (b) => { buf.setUint32(0, b >>> 0); return buf.getFloat32(0); };
const QNAN = 0x7fc12345, SNAN = 0x7f812345, MAX = 3.4028234663852886e38, MIN = 2 ** -126;
const VALUES = [0, -0, 1, -1, 1.5, 0.1, -3.75, 1e-3, 3e9, MAX, -MAX, MIN, 2 ** -140, Infinity, -Infinity, 123456.789].map((v) => bits(Math.fround(v))).concat([QNAN, SNAN]);
const IOC = 1, DZC = 2, OFC = 4, UFC = 8, IXC = 16;
const isNaNb = (b) => (b & 0x7f800000) === 0x7f800000 && (b & 0x7fffff) !== 0;

/** The reference: the result's bits and flags of op on the operands' bits (rounding to nearest, no FZ, no DN). */
function ref(op, ...ops) {
  const s = ops.find((b) => isNaNb(b) && !(b & 0x400000)), q = ops.find(isNaNb);
  if (s !== undefined) return [(s | 0x400000) >>> 0, IOC];
  if (q !== undefined) return [q, 0];
  const [x, y, z] = ops.map(float);
  let exact;
  switch (op) {
    case 'add': exact = x + y; break;
    case 'sub': exact = x - y; break;
    case 'mul': exact = x * y; break;
    case 'div': if (y === 0 && x !== 0 && Number.isFinite(x)) return [bits(x / y), DZC]; exact = x / y; break;
    case 'sqrt': if (x < 0) return [0x7fc00000, IOC]; exact = Object.is(x, -0) ? -0 : Math.sqrt(x); break;
    default: exact = x + y * z;   // fma: addend x
  }
  if (Number.isNaN(exact)) return [0x7fc00000, IOC];
  const r = Math.fround(exact);
  let flags = 0;
  if (!Number.isFinite(r) && Number.isFinite(exact)) flags |= OFC | IXC;
  else {
    // (÷ and √: exact when the rounded result gives the operand back exactly)
    const inexact = op === 'div' ? Number.isFinite(r) && Number.isFinite(y) && y !== 0 && r * y !== x : op === 'sqrt' ? r * r !== x : r !== exact;
    if (inexact) flags |= IXC;
    if (inexact && r !== 0 ? Math.abs(r) < MIN : inexact && exact !== 0 && Math.abs(exact) < MIN) flags |= UFC;
  }
  return [bits(r), flags];
}

const fn = (name, body) => `\n  .thumb_func\n  .global ${name}\n${name}:\n  ${body}\n  bx lr\n`;
const OPS = {
  add: 'vadd.f32 s0, s0, s1', sub: 'vsub.f32 s0, s0, s1', mul: 'vmul.f32 s0, s0, s1', div: 'vdiv.f32 s0, s0, s1',
  sqrt: 'vsqrt.f32 s0, s0', fma: 'vfma.f32 s0, s1, s2',
};
const ASM = [
  ...Object.entries(OPS).map(([k, body]) => fn(`f_${k}`, `vmsr fpscr, r3\n  vmov s0, r0\n  vmov s1, r1\n  vmov s2, r2\n  ${body}\n  vmov r0, s0\n  vmrs r1, fpscr`)),
  fn('f_neg', 'vmov s3, r0\n  vneg.f32 s3, s3\n  vabs.f32 s4, s3\n  vmov r0, r1, s3, s4'),
  fn('f_cvt', 'vmsr fpscr, r3\n  vmov s0, r0\n  vcvt.s32.f32 s1, s0\n  vcvtr.s32.f32 s2, s0\n  vcvt.u32.f32 s3, s0\n  vmov r0, s1\n  vmov r1, s2\n  vmov r2, s3\n  vmrs r3, fpscr'),
  fn('f_toflt', 'vmsr fpscr, r3\n  vmov s0, r0\n  vcvt.f32.s32 s1, s0\n  vcvt.f32.u32 s2, s0\n  vmov r0, s1\n  vmov r1, s2\n  vmrs r3, fpscr'),
  fn('f_fixed', 'vmov s0, r0\n  vcvt.s16.f32 s0, s0, #8\n  vmov r0, s0\n  vmov s1, r1\n  vcvt.f32.u32 s1, s1, #16\n  vmov r1, s1'),
  fn('f_half', 'vmov s0, r0\n  vcvtb.f16.f32 s1, s0\n  vcvtt.f16.f32 s1, s0\n  vmov r0, s1\n  vcvtt.f32.f16 s2, s1\n  vmov r1, s2'),
  fn('f_cmp', 'vmsr fpscr, r3\n  vmov s0, r0\n  vmov s1, r1\n  vcmp.f32 s0, s1\n  vmrs APSR_nzcv, fpscr\n  mrs r0, apsr\n  vcmpe.f32 s0, #0\n  vmrs r1, fpscr'),
  fn('f_imm', 'vmov.f32 s5, #-1.25\n  vmov.f32 s6, #0.125\n  vmov r0, r1, s5, s6'),
  fn('f_mem', 'push {r4}\n  vldmia r0!, {s8-s11}\n  vadd.f32 s8, s8, s11\n  vpush {s8-s9}\n  vpop {s12-s13}\n  vstr s12, [r1, #4]\n  vldr s14, [r1, #4]\n  vstmdb r1!, {s13-s14}\n  mov r2, r0\n  mov r3, r1\n  pop {r4}'),
].join('');
const FPU = { asm: ASM, part: 'stm32f401re', fpu: true };
const fpuOn = { setup: (c) => { c.scs.cpacr = 0xf << 20; } };
const hex = (v) => `0x${(v >>> 0).toString(16)}`;

test('#6647 VADD, VSUB, VMUL, VDIV, VSQRT, VFMA: each result\'s bits and FPSCR\'s flags against the reference (to nearest)', async () => {
  const mcu = await load(FPU);
  const bad = [];
  for (const op of Object.keys(OPS)) {
    for (const a of VALUES) for (const b of (op === 'sqrt' ? [0] : VALUES)) for (const c of (op === 'fma' ? VALUES.slice(0, 8) : [0])) {
      const ops = op === 'fma' ? [a, b, c] : op === 'sqrt' ? [a] : [a, b];
      const cpu = call(mcu, `f_${op}`, [a, b, c, 0], fpuOn);
      const [r, flags] = ref(op, ...ops);
      if (cpu.r[0] !== r || (cpu.r[1] & 0x9f) !== flags) bad.push(`${op} ${ops.map(hex).join(' ')}: ${hex(cpu.r[0])} ${hex(cpu.r[1] & 0x9f)} (${hex(r)} ${hex(flags)})`);
    }
  }
  assert.deepEqual(bad.slice(0, 12), []);
  assert.deepEqual([...call(mcu, 'f_neg', [bits(-2.5)], fpuOn).r.slice(0, 2)], [bits(2.5), bits(2.5)], 'VNEG, VABS');
  assert.deepEqual([...call(mcu, 'f_neg', [SNAN], fpuOn).r.slice(0, 2)], [(SNAN | 0x80000000) >>> 0, SNAN], 'VNEG, VABS: the sign bit only');
});

test('#6647 the rounding modes, flush to zero, the default NaN', async () => {
  const mcu = await load(FPU);
  const add = (a, b, fpscr) => { const c = call(mcu, 'f_add', [bits(a), bits(b), 0, fpscr], fpuOn); return [float(c.r[0]), c.r[1] & 0x9f]; };
  const tiny = 2 ** -30;
  assert.deepEqual(add(1, tiny, 0), [1, IXC], 'to nearest');
  assert.deepEqual(add(1, tiny, 1 << 22), [1 + 2 ** -23, IXC], 'towards +∞');
  assert.deepEqual(add(-1, -tiny, 2 << 22), [-1 - 2 ** -23, IXC], 'towards -∞');
  assert.deepEqual(add(-1, -tiny, 3 << 22), [-1, IXC], 'towards zero');
  assert.deepEqual(add(MAX, MAX, 3 << 22), [MAX, OFC | IXC], 'an overflow towards zero: the largest float');
  assert.ok(Object.is(add(1, -1, 2 << 22)[0], -0), 'an exact zero towards -∞: -0');
  assert.ok(Object.is(add(1, -1, 0)[0], 0));
  // FZ: a denormal operand read as zero (IDC), a denormal result flushed (UFC)
  const fz = call(mcu, 'f_add', [bits(2 ** -140), bits(0), 0, 1 << 24], fpuOn);
  assert.deepEqual([fz.r[0], fz.r[1] & 0x9f], [0, 0x80]);
  const under = call(mcu, 'f_mul', [bits(2 ** -100), bits(2 ** -30), 0, 1 << 24], fpuOn);
  assert.deepEqual([under.r[0], under.r[1] & 0x9f], [0, UFC]);
  // DN: any NaN result the default one
  const dn = call(mcu, 'f_add', [QNAN, bits(1), 0, 1 << 25], fpuOn);
  assert.equal(dn.r[0], 0x7fc00000);
});

test('#6647 the conversions: VCVT to integers (toward zero, and VCVTR by FPSCR), from them, fixed point, half precision; VMOV\'s immediate', async () => {
  const mcu = await load(FPU);
  const cvt = (f, fpscr = 0) => { const c = call(mcu, 'f_cvt', [bits(f), 0, 0, fpscr], fpuOn); return [c.r[0] | 0, c.r[1] | 0, c.r[2], c.r[3] & 0x9f]; };
  assert.deepEqual(cvt(2.5), [2, 2, 2, IXC], '2.5: toward zero 2, to nearest even 2');
  assert.deepEqual(cvt(3.5), [3, 4, 3, IXC]);
  assert.deepEqual(cvt(-2.5), [-2, -2, 0, IXC | IOC], 'negative to unsigned: 0, invalid');
  assert.deepEqual(cvt(-2.5, 2 << 22), [-2, -3, 0, IXC | IOC], 'VCVTR towards -∞');
  assert.deepEqual(cvt(3e9), [0x7fffffff, 0x7fffffff, 3000000000, IOC]);
  assert.deepEqual(cvt(float(QNAN)), [0, 0, 0, IOC]);
  const back = (v) => { const c = call(mcu, 'f_toflt', [v, 0, 0, 0], fpuOn); return [float(c.r[0]), float(c.r[1]), c.r[3] & 0x9f]; };
  assert.deepEqual(back(-7), [-7, 4294967296, IXC], 'the unsigned 4294967289 rounded: inexact');
  assert.deepEqual(back(16777217), [16777216, 16777216, IXC]);
  const fixed = call(mcu, 'f_fixed', [bits(-1.5), 0x18000], fpuOn);
  assert.deepEqual([fixed.r[0], float(fixed.r[1])], [(-384 >>> 0), 1.5], 'S16 with 8 fraction bits, sign-extended; U32 with 16');
  const half = call(mcu, 'f_half', [bits(0.1)], fpuOn);
  assert.deepEqual([half.r[0], float(half.r[1])], [0x2e662e66, 0.0999755859375], '0.1 as a half: 0x2E66 in both halves, back');
  const imm = call(mcu, 'f_imm', [], fpuOn);
  assert.deepEqual([float(imm.r[0]), float(imm.r[1])], [-1.25, 0.125]);
});

test('#6647 VCMP and VCMPE, VMRS APSR_nzcv; VLDM, VSTM, VPUSH, VPOP, VLDR, VSTR', async () => {
  const mcu = await load(FPU);
  const cmp = (a, b) => { const c = call(mcu, 'f_cmp', [a, b, 0, 0], fpuOn); return [c.r[0] >>> 28, c.r[1] & 0x9f]; };
  assert.deepEqual(cmp(bits(1), bits(2)), [8, 0], 'less: N');
  assert.deepEqual(cmp(bits(2), bits(2)), [6, 0], 'equal: Z, C');
  assert.deepEqual(cmp(bits(0), bits(-0)), [6, 0], '+0 and -0 equal');
  assert.deepEqual(cmp(bits(3), bits(-1)), [2, 0], 'greater: C');
  assert.deepEqual(cmp(QNAN, bits(1)), [3, IOC], 'unordered: C, V; VCMPE of a quiet NaN with 0 invalid');
  assert.deepEqual(cmp(bits(1), SNAN), [3, IOC]);
  const at = 0x20001000;
  [1.5, 2, 3, 4.25].forEach((v, i) => mcu.bus.write(at + 4 * i, 4, bits(v)));
  const c = call(mcu, 'f_mem', [at, at + 0x100], fpuOn);
  assert.equal(c.r[2], at + 16, 'VLDMIA r0!');
  assert.equal(c.r[3], at + 0x100 - 8, 'VSTMDB r1!');
  assert.equal(float(mcu.bus.read(at + 0x104, 4)), 5.75, 'VADD of the loaded, pushed, popped, stored');
  assert.deepEqual([mcu.bus.read(at + 0xf8, 4), mcu.bus.read(at + 0xfc, 4)].map(float), [2, 5.75], 'VSTMDB s13-s14');
  assert.equal(c.r[13], 0x20000000 + 96 * 1024, 'VPUSH and VPOP balanced');
});

const C = `
float dist(float x, float y) { return __builtin_sqrtf(x * x + y * y); }
float newton(float a) { float x = a; for (int i = 0; i < 6; i++) x = 0.5f * (x + a / x); return x; }
int round_trip(int v) { return (int) ((float) v * 0.25f + 0.5f); }
float horner(float x) { return ((2.5f * x - 1.0f) * x + 0.125f) * x - 3.0f; }
__attribute__((used)) void halt2(void) { }
`;

test('#7151 the D registers\' transfers on a single-precision FPU (the M4F\'s, the M33\'s): VPUSH and VPOP of D8-D9, VLDR.64, VSTR.64, VLDM and VSTM of D registers, VMOV between two core registers and a D register', async () => {
  const asm = fn('f_d', `vmov s16, s17, r0, r1
  vmov d9, r2, r3
  vpush {d8-d9}
  vmov.f32 s16, #1.0
  vmov.f32 s19, #1.0
  vpop {d8-d9}
  ldr r12, =0x20001000
  vstr d8, [r12]
  vstr d9, [r12, #8]
  vldr d0, [r12, #8]
  vldmia r12, {d1-d2}
  vstmdb r12!, {d0}
  vmov r0, r1, d0
  vmov r2, r3, d1
  ldr r1, [r12]
  ldr r3, [r12, #4]`) + '\n  .ltorg\n';
  for (const options of [{ part: 'stm32f401re' }, { part: 'stm32f401re', core: 'cortex-m33' }]) {
    const mcu = await load({ asm, ...options, fpu: true });
    const c = call(mcu, 'f_d', [0x11111111, 0x22222222, 0x33333333, 0x44444444], fpuOn);
    assert.deepEqual([...c.r.subarray(0, 4)].map(hex), ['0x33333333', '0x33333333', '0x11111111', '0x44444444'], options.core ?? 'cortex-m4');
    assert.deepEqual([...c.fpu.s.subarray(16, 20)].map(hex), ['0x11111111', '0x22222222', '0x33333333', '0x44444444'], 'D8-D9 popped back');
    assert.equal(c.r[12], 0x20000ff8, 'VSTMDB\'s writeback: one D register, 8 bytes');
    assert.deepEqual(mcu.cpu.log, []);
  }
});

test('#6647 C compiled by clang -O2 for the hard-float ABI: its results against the same computations rounded to single in JavaScript', async () => {
  const mcu = await load({ c: C, part: 'stm32f401re', fpu: true, cflags: ['-O2', '-fno-math-errno'] });
  const f = Math.fround;
  const run = (name, args, s) => {
    const cpu = call(mcu, name, args, { setup: (c) => { c.scs.cpacr = 0xf << 20; s?.(c); } });
    return cpu;
  };
  const sreg = (vals) => (c) => vals.forEach((v, i) => { c.fpu.s[i] = bits(v); });
  assert.equal(float(run('dist', [], sreg([3, 4])).fpu.s[0]), 5);
  let x = f(2);
  for (let i = 0; i < 6; i++) x = f(f(0.5) * f(x + f(2 / x)));
  assert.equal(float(run('newton', [], sreg([2])).fpu.s[0]), x);
  assert.equal(run('round_trip', [10]).r[0], 3);
  const h = (v) => f(f(f(f(f(f(2.5) * v) - 1) * v) + f(0.125)) * v) - 3;
  for (const v of [0, 1, -1.5, 7.25, 1e-3]) assert.equal(float(run('horner', [], sreg([f(v)])).fpu.s[0]), f(h(f(v))), `horner(${v})`);
});

test('#6647 an interrupt\'s extended frame: S0-S15 and FPSCR kept across it, EXC_RETURN 0xFFFFFFE9, the handler\'s FPSCR from FPDSCR', async () => {
  const asm = `
  .syntax unified
  .thumb
  .section .vectors, "a"
  .word __stack, reset, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, tick
  .text
  .thumb_func
reset:
  ldr r0, =0xe000ed88
  ldr r1, =0xf00000
  str r1, [r0]                 @ CPACR: CP10, CP11
  ldr r0, =0xe000ef3c
  ldr r1, =0x00c00000
  str r1, [r0]                 @ FPDSCR: towards zero
  vmov.f32 s0, #1.5
  vmov.f32 s15, #-2.0
  ldr r1, =0x02000000
  vmsr fpscr, r1               @ DN
  ldr r0, =0xe000e010
  movs r1, #99
  str r1, [r0, #4]
  movs r1, #7
  str r1, [r0]                 @ SysTick
1:
  ldr r2, =seen
  ldr r2, [r2]
  cmp r2, #0
  beq 1b
  vmov r4, s0
  vmov r5, s15
  vmrs r6, fpscr
  bkpt #0
  .ltorg
  .thumb_func
tick:
  ldr r0, =seen
  str lr, [r0]
  vmrs r1, fpscr
  str r1, [r0, #4]
  vmov.f32 s0, #3.0
  vmov.f32 s15, #3.0
  ldr r1, =0
  vmsr fpscr, r1
  ldr r0, =0xe000e010
  movs r1, #0
  str r1, [r0]
  bx lr
  .ltorg
  .bss
  .global seen
seen: .word 0, 0
`;
  const mcu = await load({ asm, part: 'stm32f401re', fpu: true, runtime: false });
  mcu.cpu.run(10000);
  assert.equal(mcu.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual([mcu.bus.read(mcu.sym('seen'), 4), mcu.bus.read(mcu.sym('seen') + 4, 4)], [0xffffffe9, 0x00c00000]);
  assert.deepEqual([float(mcu.cpu.r[4]), float(mcu.cpu.r[5]), mcu.cpu.r[6]], [1.5, -2, 0x02000000]);
  assert.equal(mcu.cpu.r[13], 0x20000000 + 96 * 1024, 'the 26-word frame unstacked');
  assert.equal(mcu.cpu.control & 4, 4, 'CONTROL.FPCA back');
});

test('#6647 NOCP: a floating-point instruction with CPACR\'s CP10 off, or on the Cortex-M3', async () => {
  const off = await load(FPU);
  assert.throws(() => call(off, 'f_add', [0, 0, 0, 0]), /did not return/);
  assert.match(off.cpu.log[0].message, /^UsageFault at 0x0800[0-9A-F]{4}: a floating-point instruction with the FPU off \(SCB->CPACR's CP10 and CP11\) 0xEEE1 0x3A10$/);
  const m3 = await load({ asm: fn('vadd', '.inst.w 0xee300a20'), part: 'stm32f103c8' });
  assert.throws(() => call(m3, 'vadd', []), /did not return/);
  assert.match(m3.cpu.log[0].message, /: a floating-point instruction, but the Cortex-M3 has no FPU 0xEE30 0x0A20$/);
});
