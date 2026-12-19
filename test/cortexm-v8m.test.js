// The Cortex-M33's ARMv8-M Mainline additions in the emulator (#7038, phase 1; packages/silinx-cortexm/src/v8m.js,
// fpv5.js, the stack limits in cpu.js and exceptions.js): programs assembled and compiled by LLVM (@silinx/clang-arm,
// thumbv8m.main, -mcpu=cortex-m33, the FPv5-SP), run on an STM32F401RE's memories with the M33's core, checked against
// the ARMv8-M ARM (DDI 0553): the core's registers (CPUID, CCR, MVFR2); the load-acquires and store-releases and their
// exclusives (the local monitor, alignment); TT's attribution by the SAU; SG, BXNS and BLXNS in the Secure state;
// MSPLIM and PSPLIM (an instruction under the limit faults with STKOF before it changes the SP or the memory, an MSR
// does not; an exception's entry under it derives a HardFault or a UsageFault); the Non-secure bank's registers; FPv5's
// VSEL, VMAXNM, VMINNM, VRINT…, VCVTA… against a reference written here from IEEE 754, and C compiled for them; none of
// them on a Cortex-M4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, call } from './cortexm-lib.mjs';

const M33 = { part: 'stm32f401re', core: 'cortex-m33' };
const fn = (name, body) => `\n  .thumb_func\n  .global ${name}\n${name}:\n  ${body}\n  bx lr\n`;
const RAM = 0x20000400;
const SCB = 0xe000ed00;
const fpuOn = { setup: (c) => { c.scs.cpacr = 0xf << 20; } };

test('#7038 the Cortex-M33\'s registers: CPUID r1p0, CCR\'s STKALIGN and bit 0 read as one, MVFR2, SHCSR\'s SecureFault enable', async () => {
  const mcu = await load({ asm: fn('nop', 'nop'), ...M33 });
  const { bus, cpu } = mcu;
  assert.equal(bus.read(SCB, 4), 0x411fd210);
  assert.equal(bus.read(SCB + 0x14, 4), 0x201);
  bus.write(SCB + 0x14, 4, 0x418);   // STKOFHFNMIGN, DIV_0_TRP, UNALIGN_TRP: STKALIGN and bit 0 stay
  assert.equal(bus.read(SCB + 0x14, 4), 0x619);
  assert.equal(bus.read(0xe000ef48, 4), 0x40);
  bus.write(SCB + 0x24, 4, 0x80000);
  assert.equal(bus.read(SCB + 0x24, 4), 0x80000);
  assert.equal(cpu.exceptions.enabled[7], 1);
  assert.deepEqual(cpu.log, [], 'no unmodelled register');
});

test('#7038 LDA, STL and their byte and halfword forms; LDAEX and STLEX with the local monitor; an unaligned LDA a UsageFault', async () => {
  const asm = [
    fn('rel', 'stl r1, [r0]\n  stlb r2, [r0]\n  lda r3, [r0]\n  adds r0, #4\n  stlh r2, [r0]\n  ldah r1, [r0]\n  ldab r2, [r0]\n  mov r0, r3'),
    fn('excl', 'ldaex r2, [r0]\n  adds r2, #1\n  stlex r3, r2, [r0]\n  ldaexb r2, [r0]\n  clrex\n  stlexb r1, r2, [r0]\n  ldaexh r2, [r0]\n  stlexh r12, r2, [r0]\n  ldr r2, [r0]\n  orr r0, r3, r1, lsl #1\n  orr r0, r0, r12, lsl #2\n  mov r1, r2'),
    fn('una', 'lda r0, [r0]'),
  ].join('');
  const mcu = await load({ asm, ...M33 });
  const r = call(mcu, 'rel', [RAM, 0x11223344, 0xa5b6]);
  assert.deepEqual([r.r[0], r.r[1], r.r[2]], [0x112233b6, 0xa5b6, 0xb6]);
  mcu.bus.write(RAM, 4, 0x1234);
  const x = call(mcu, 'excl', [RAM]);
  assert.deepEqual([x.r[0], x.r[1]], [0b010, 0x1235], 'STLEX 0 (stored), STLEXB after CLREX 1, STLEXH 0');
  assert.throws(() => call(mcu, 'una', [RAM + 2]), /did not return/);
  assert.match(mcu.cpu.log[0].message, /^UsageFault at 0x0800[0-9A-F]{4}: unaligned access at 0x20000402$/);
  assert.ok(mcu.cpu.exceptions.cfsr & (1 << 24), 'CFSR.UNALIGNED');
});

test('#7209 LR as LDAEXB\'s, LDA\'s, STLEX\'s and TT\'s register (GCC\'s, CircuitPython\'s); SP and PC still undefined', async () => {
  const asm = [
    fn('lr', 'push {lr}\n  ldaexb lr, [r0]\n  mov r1, lr\n  lda lr, [r0]\n  mov r2, lr\n  stlex lr, r2, [r0]\n  mov r3, lr\n  tt lr, r0\n  mov r12, lr\n  pop {lr}'),
    fn('sp', '.inst.w 0xe8d0dfcf'),
  ].join('');
  const mcu = await load({ asm, ...M33 });
  mcu.bus.write(RAM, 4, 0x12345678);
  const c = call(mcu, 'lr', [RAM]);
  assert.deepEqual([c.r[1], c.r[2], c.r[3], c.r[12]], [0x78, 0x12345678, 0, 0x4c0000], 'STLEX 0: LDAEXB\'s monitor still open on the address');
  assert.throws(() => call(mcu, 'sp', [RAM]), /did not return/);
  assert.match(mcu.cpu.log[0].message, /: undefined instruction 0xE8D0 0xDFCF$/);
});

test('#9126 regression: LR as MRS\'s register (CircuitPython\'s, its PRIMASK saved there); SP and PC still undefined', async () => {
  const asm = [
    fn('mrslr', 'push {lr}\n  cpsid i\n  mrs lr, primask\n  mov r1, lr\n  cpsie i\n  mrs lr, primask\n  mov r2, lr\n  pop {lr}'),
    fn('mrssp', '.inst.w 0xf3ef8d10'),
  ].join('');
  const mcu = await load({ asm, ...M33 });
  const c = call(mcu, 'mrslr');
  assert.deepEqual([c.r[1], c.r[2]], [1, 0]);
  assert.throws(() => call(mcu, 'mrssp'), /did not return/);
  assert.match(mcu.cpu.log[0].message, /: undefined instruction 0xF3EF 0x8D10$/);
});

test('#7038 TT, TTT, TTA, TTAT: an address\'s SAU region and security; SG a NOP, BXNS and BLXNS to a Secure address', async () => {
  const SAU = 0xe000edd0;
  const asm = [
    fn('tt', 'tt r0, r0\n  ttt r1, r1\n  tta r2, r2\n  ttat r3, r3'),
    fn('sgc', 'sg\n  adds r0, #1\n  push {lr}\n  adr r1, 1f\n  adds r1, #1\n  blxns r1\n  pop {lr}\n  adr r1, 2f\n  adds r1, #1\n  bxns r1\n  movs r0, #0\n  .align 2\n2:\n  adds r0, #10\n  bx lr\n  .align 2\n1:\n  adds r0, #100\n  bx lr\n  .align 2'),
    fn('ns', 'adr r1, 1f\n  bxns r1\n  .align 2\n1:\n  nop'),
  ].join('');
  const mcu = await load({ asm, ...M33 });
  // the SAU off: all Secure (S, R, RW), ALLNS: all Non-secure (NSR, NSRW too); the PPB's privileged
  let c = call(mcu, 'tt', [0x20000000, 0x20000000, 0xe000ed00, 0xe000ed00]);
  assert.deepEqual([...c.r.subarray(0, 4)], [0x4c0000, 0x4c0000, 0x4c0000, 0x400000]);
  c = call(mcu, 'tt', [0x20000000, 0x20000000, 0x20000000, 0x20000000], { setup: (cpu) => { cpu.bus.write(SAU, 4, 2); } });
  assert.deepEqual([...c.r.subarray(0, 4)], [0x3c0000, 0x3c0000, 0x3c0000, 0x3c0000]);
  // the SAU on: region 2 (0x20001000..0x20001FFF) Non-secure, region 5 (0x20003000..) Non-secure callable
  const sau = (cpu) => {
    for (const [n, base, limit] of [[2, 0x20001000, 0x20001fe1], [5, 0x20003000, 0x20003fe3]]) {
      cpu.bus.write(SAU + 8, 4, n); cpu.bus.write(SAU + 12, 4, base); cpu.bus.write(SAU + 16, 4, limit);
    }
    cpu.bus.write(SAU, 4, 1);
  };
  c = call(mcu, 'tt', [0x20001800, 0x20003004, 0x20000000, 0x20001fff], { setup: sau });
  assert.deepEqual([...c.r.subarray(0, 4)], [0x3e0200, 0x4e0500, 0x4c0000, 0x3e0200]);
  assert.equal(mcu.bus.read(SAU + 4, 4), 8, 'SAU_TYPE: 8 regions');
  assert.equal(call(mcu, 'sgc', [0]).r[0], 111);
  assert.throws(() => call(mcu, 'ns', []), /did not return/);
  assert.match(mcu.cpu.lockup.reason, /^BXNS to 0x0800[0-9A-F]{4}: a call into the Non-secure state, which is not emulated$/);
});

test('#7038 MSPLIM: SUB SP, PUSH, a store with writeback under the limit fault (STKOF) with the SP and the memory as they were (the UsageFault\'s own frame under it too: the SP at the limit); an MSR does not', async () => {
  const asm = `
  .section .vectors, "a"
  .word __stack
  .word reset
  .word 0, hard_h, 0, 0, usage_h
  .text
  .thumb_func
reset:
  ldr r0, =0xe000ed24
  ldr r1, =0x40000        @ SHCSR: the UsageFault on
  str r1, [r0]
  ldr r0, =0x20000700
  msr msplim, r0
  mrs r1, msplim
  ldr r0, =0x20000800
  mov sp, r0
  ldr r2, =0xdeadbeef
  ldr r3, =0x200006f8
  str r2, [r3]
  str r2, [r3, #4]
  movs r4, #0
  cmp r5, #1
  beq 1f
  cmp r5, #2
  beq 2f
  cmp r5, #3
  beq 3f
  sub sp, #0x104
  bkpt #9
1:
  sub sp, #0xf8
  push {r0, r1, r2, r3}
  bkpt #9
2:
  sub sp, #0xfc
  str r2, [sp, #-8]!
  bkpt #9
3:
  ldr r0, =0x20000600
  msr msp, r0
  mov r4, sp
  bkpt #0
  .thumb_func
usage_h:
  ldr r0, =0xe000ed28
  ldr r4, [r0]
  bkpt #0
  .thumb_func
hard_h:
  bkpt #8
  .ltorg
`;
  for (const [k, sp] of [[0, 0x200007e0], [1, 0x20000700], [2, 0x20000700]]) {
    const mcu = await load({ asm, ...M33, runtime: false });
    mcu.cpu.r[5] = k;
    mcu.cpu.run(10000);
    assert.equal(mcu.cpu.halted?.imm, 0, `case ${k}: the UsageFault's handler`);
    assert.equal(mcu.cpu.r[4], 1 << 20, 'CFSR.STKOF');
    assert.equal(mcu.cpu.r[1], 0x20000700, 'MSPLIM read back');
    assert.deepEqual([mcu.bus.read(0x200006f8, 4), mcu.bus.read(0x200006fc, 4)], [0xdeadbeef, 0xdeadbeef], 'the memory under the limit untouched');
    assert.equal(mcu.cpu.r[13], sp, `case ${k}: the frame stacked from the SP as it was, or not stacked`);
    assert.match(mcu.cpu.log[0].message, /^UsageFault at 0x0800[0-9A-F]{4}: stack overflow: the SP to 0x200006[0-9A-F]{2}, under its limit 0x20000700 \(MSPLIM\)$/);
  }
  const mcu = await load({ asm, ...M33, runtime: false });
  mcu.cpu.r[5] = 3;
  mcu.cpu.run(10000);
  assert.deepEqual([mcu.cpu.halted?.imm, mcu.cpu.r[4], mcu.cpu.log], [0, 0x20000600, []], 'an MSR of the MSP not checked');
});

test('#7038 an exception\'s entry under the stack\'s limit: the SP at the limit, nothing stacked, a HardFault (FORCED) taken first, the SVC pending; on the PSP, PSPLIM', async () => {
  const asm = (psp) => `
  .section .vectors, "a"
  .word __stack
  .word reset
  .word 0, hard_h, 0, 0, 0, 0, 0, 0, 0, svc_h
  .text
  .thumb_func
reset:
  ldr r0, =0x20000800
  ${psp ? 'msr psp, r0\n  ldr r1, =0x200007f0\n  msr psplim, r1\n  movs r1, #2\n  msr control, r1\n  isb' : 'mov sp, r0\n  ldr r1, =0x200007f0\n  msr msplim, r1'}
  ldr r2, =0xdeadbeef
  ldr r3, =0x200007f0
  str r2, [r3]
  svc #1
  bkpt #9
  .thumb_func
hard_h:
  mrs r4, ${psp ? 'psp' : 'msp'}
  ldr r0, =0xe000ed2c
  ldr r5, [r0]
  ldr r0, =0xe000ed04
  ldr r6, [r0]
  mov r7, lr
  bkpt #0
  .thumb_func
svc_h:
  bkpt #7
  .ltorg
`;
  for (const psp of [false, true]) {
    const mcu = await load({ asm: asm(psp), ...M33, runtime: false });
    mcu.cpu.run(10000);
    const { cpu } = mcu;
    assert.equal(cpu.halted?.imm, 0, 'the HardFault\'s handler');
    assert.equal(cpu.r[4], 0x200007f0, 'the SP at its limit');
    assert.equal(mcu.bus.read(0x200007f0, 4), 0xdeadbeef, 'nothing stacked');
    assert.equal(cpu.r[5], 0x40000000, 'HFSR.FORCED');
    assert.equal((cpu.r[6] >>> 12) & 0x1ff, 11, 'the SVC pending');
    assert.equal(cpu.r[7], psp ? 0xfffffffd : 0xfffffff9);
    assert.equal(cpu.exceptions.cfsr, 1 << 20);
    assert.match(cpu.log[0].message, new RegExp(`^HardFault: stacking for SVCall at 0x200007E0, under the stack's limit 0x200007F0 \\(a stack overflow\\)$`));
  }
});

test('#7038 the Non-secure bank\'s special registers from the Secure state; CONTROL.SFPA set by a floating-point instruction', async () => {
  const asm = fn('ns', `msr msp_ns, r0
  msr psp_ns, r1
  msr msplim_ns, r2
  msr psplim_ns, r3
  movs r12, #1
  msr primask_ns, r12
  msr faultmask_ns, r12
  movs r12, #0xf0
  msr basepri_ns, r12
  movs r12, #2
  msr control_ns, r12
  mrs r0, sp_ns
  mrs r1, msp_ns
  mrs r2, psplim_ns
  mrs r3, basepri_ns
  vmov s0, r3
  mrs r12, control`);
  const mcu = await load({ asm, ...M33, fpu: true });
  const c = call(mcu, 'ns', [0x20001004, 0x20002000, 0x2000100f, 0x20000fff], fpuOn);
  assert.deepEqual([...c.r.subarray(0, 4)], [0x20002000, 0x20001004, 0x20000ff8, 0xf0]);
  assert.deepEqual(c.v8.ns, { msp: 0x20001004, psp: 0x20002000, msplim: 0x20001008, psplim: 0x20000ff8, primask: 1, basepri: 0xf0, faultmask: 1, control: 2 });
  assert.equal(c.r[12], 12, 'CONTROL: FPCA and SFPA');
});

// FPv5's reference (IEEE 754-2008, the ARMv8-M ARM's FPRoundInt, FPMaxNum, FPToFixed): round to nearest, no FZ, no DN
const buf = new DataView(new ArrayBuffer(4));
const bits = (f) => { buf.setFloat32(0, f); return buf.getUint32(0); };
const float = (b) => { buf.setUint32(0, b >>> 0); return buf.getFloat32(0); };
const QNAN = 0x7fc12345, SNAN = 0x7f812345, IOC = 1, IXC = 16;
const isNaNb = (b) => (b & 0x7f800000) === 0x7f800000 && (b & 0x7fffff) !== 0;
const VALUES = [0, -0, 0.5, -0.5, 1.5, 2.5, -2.5, 0.3, -0.7, 3.75, -1e-3, 8388607.5, 1e10, -3e9, 4294967295.5, 2 ** -140, Infinity, -Infinity]
  .map((v) => bits(Math.fround(v))).concat([QNAN, SNAN]);
const ROUND = {
  a: (x) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5),
  n: (x) => { const f = Math.floor(x), d = x - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 ? f + 1 : f; },
  p: Math.ceil, m: Math.floor, z: Math.trunc,
};
function refRint(b, mode, exact) {
  if (isNaNb(b)) return b & 0x400000 ? [b, 0] : [(b | 0x400000) >>> 0, IOC];
  const x = float(b);
  if (!Number.isFinite(x) || x === 0) return [b, 0];
  let r = ROUND[mode](x);
  if (r === 0) r = x < 0 ? -0 : 0;
  return [bits(r), exact && r !== x ? IXC : 0];
}
function refCvt(b, mode, signed) {
  if (isNaNb(b)) return [0, IOC];
  const x = float(b), r = ROUND[mode](x), lo = signed ? -(2 ** 31) : 0, hi = signed ? 2 ** 31 - 1 : 2 ** 32 - 1;
  if (r < lo || r > hi) return [(r < lo ? lo : hi) >>> 0, IOC];
  return [r >>> 0, r !== x ? IXC : 0];
}
function refMaxNum(a, b, min) {
  const q = (v) => isNaNb(v) && (v & 0x400000);
  if (q(a) && !isNaNb(b)) a = b; else if (q(b) && !isNaNb(a)) b = a;
  const s = [a, b].find((v) => isNaNb(v) && !(v & 0x400000));
  if (s !== undefined) return [(s | 0x400000) >>> 0, IOC];
  if (isNaNb(a)) return [a, 0];
  const x = float(a), y = float(b);
  if (x === 0 && y === 0) return [(min ? (a | b) : (a & b)) >>> 0, 0];
  return [bits(min ? Math.min(x, y) : Math.max(x, y)), 0];
}

const FPV5 = [
  ...['a', 'n', 'p', 'm'].map((m) => fn(`rint_${m}`, `vmsr fpscr, r3\n  vmov s0, r0\n  vrint${m}.f32 s1, s0\n  vmov r0, s1\n  vmrs r1, fpscr`)),
  ...['a', 'n', 'p', 'm'].flatMap((m) => [fn(`cvts_${m}`, `vmsr fpscr, r3\n  vmov s0, r0\n  vcvt${m}.s32.f32 s1, s0\n  vmov r0, s1\n  vmrs r1, fpscr`), fn(`cvtu_${m}`, `vmsr fpscr, r3\n  vmov s0, r0\n  vcvt${m}.u32.f32 s1, s0\n  vmov r0, s1\n  vmrs r1, fpscr`)]),
  ...[['r', ''], ['z', ''], ['x', '']].map(([m]) => fn(`rint_${m}`, `vmsr fpscr, r3\n  vmov s0, r0\n  vrint${m}.f32 s1, s0\n  vmov r0, s1\n  vmrs r1, fpscr`)),
  fn('maxnm', 'vmsr fpscr, r3\n  vmov s0, r0\n  vmov s1, r1\n  vmaxnm.f32 s2, s0, s1\n  vmov r0, s2\n  vmrs r1, fpscr'),
  fn('minnm', 'vmsr fpscr, r3\n  vmov s0, r0\n  vmov s1, r1\n  vminnm.f32 s2, s0, s1\n  vmov r0, s2\n  vmrs r1, fpscr'),
  fn('vsel', 'vmov s0, r0\n  vmov s1, r1\n  cmp r2, r3\n  vseleq.f32 s2, s0, s1\n  vselvs.f32 s3, s0, s1\n  vselge.f32 s4, s0, s1\n  vselgt.f32 s5, s0, s1\n  vmov r0, r1, s2, s3\n  vmov r2, r3, s4, s5'),
].join('');

test('#7038 FPv5\'s VRINTA, VRINTN, VRINTP, VRINTM, VRINTR, VRINTZ, VRINTX against the reference, FPSCR\'s modes and flags', async () => {
  const mcu = await load({ asm: FPV5, ...M33, fpu: true });
  const run = (name, b, fpscr = 0) => { const c = call(mcu, name, [b, 0, 0, fpscr], fpuOn); return [c.r[0], c.r[1] & 0x9f]; };
  for (const b of VALUES) {
    for (const m of ['a', 'n', 'p', 'm']) assert.deepEqual(run(`rint_${m}`, b), refRint(b, m, false), `vrint${m} ${b.toString(16)}`);
    assert.deepEqual(run('rint_z', b), refRint(b, 'z', false), `vrintz ${b.toString(16)}`);
    // VRINTR and VRINTX by FPSCR's mode (towards -∞ here: RMode 2), VRINTX's IXC
    assert.deepEqual(run('rint_r', b, 2 << 22), refRint(b, 'm', false), `vrintr ${b.toString(16)}`);
    assert.deepEqual(run('rint_x', b, 2 << 22), refRint(b, 'm', true), `vrintx ${b.toString(16)}`);
    assert.deepEqual(run('rint_x', b), refRint(b, 'n', true), `vrintx ${b.toString(16)}`);
  }
});

test('#7038 FPv5\'s VCVTA, VCVTN, VCVTP, VCVTM to signed and unsigned integers: rounded, saturated, IOC and IXC', async () => {
  const mcu = await load({ asm: FPV5, ...M33, fpu: true });
  for (const b of VALUES) {
    for (const m of ['a', 'n', 'p', 'm']) {
      for (const [k, signed] of [['s', true], ['u', false]]) {
        const c = call(mcu, `cvt${k}_${m}`, [b, 0, 0, 0], fpuOn);
        assert.deepEqual([c.r[0], c.r[1] & 0x9f], refCvt(b, m, signed), `vcvt${m}.${k}32 ${b.toString(16)}`);
      }
    }
  }
});

test('#7038 FPv5\'s VMAXNM and VMINNM (a quiet NaN against a number the number, +0 above -0), VSEL\'s EQ, VS, GE, GT', async () => {
  const mcu = await load({ asm: FPV5, ...M33, fpu: true });
  for (const a of VALUES) {
    for (const b of VALUES) {
      for (const [name, min] of [['maxnm', false], ['minnm', true]]) {
        const c = call(mcu, name, [a, b, 0, 0], fpuOn);
        assert.deepEqual([c.r[0], c.r[1] & 0x9f], refMaxNum(a, b, min), `${name} ${a.toString(16)} ${b.toString(16)}`);
      }
    }
  }
  const sel = (x, y) => { const c = call(mcu, 'vsel', [1, 2, x, y], fpuOn); return [...c.r.subarray(0, 4)]; };
  assert.deepEqual(sel(5, 5), [1, 2, 1, 2]);
  assert.deepEqual(sel(6, 5), [2, 2, 1, 1]);
  assert.deepEqual(sel(4, 5), [2, 2, 2, 2]);
  assert.deepEqual(sel(0x80000000, 1), [2, 1, 2, 2], 'VS: the subtraction overflows');
});

test('#7038 C for the Cortex-M33\'s FPv5 (floorf, ceilf, roundf, truncf, rintf, fmaxf, fminf inlined), and none of FPv5 nor ARMv8-M on a Cortex-M4', async () => {
  const c = `
float f_floor(float x) { return __builtin_floorf(x); }
float f_ceil(float x) { return __builtin_ceilf(x); }
float f_round(float x) { return __builtin_roundf(x); }
float f_trunc(float x) { return __builtin_truncf(x); }
float f_rint(float x) { return __builtin_rintf(x); }
float f_max(float x, float y) { return __builtin_fmaxf(x, y); }
float f_min(float x, float y) { return __builtin_fminf(x, y); }
int f_lround(float x) { return (int)__builtin_roundf(x); }
`;
  // (no libm is linked: a call to floorf… would not link, so each is FPv5's instruction)
  const mcu = await load({ c, ...M33, fpu: true, cflags: ['-O2', '-fno-math-errno'] });
  const f = (name, ...xs) => {
    const cpu = call(mcu, name, [], { setup: (k) => { k.scs.cpacr = 0xf << 20; xs.forEach((x, i) => { k.fpu.s[i] = bits(x); }); } });
    return name === 'f_lround' ? cpu.r[0] | 0 : float(cpu.fpu.s[0]);
  };
  assert.deepEqual([f('f_floor', -2.5), f('f_ceil', -2.5), f('f_round', -2.5), f('f_trunc', -2.5), f('f_rint', -2.5)], [-3, -2, -3, -2, -2]);
  assert.deepEqual([f('f_max', 1.5, NaN), f('f_min', -0, 0), f('f_lround', 2.5)], [1.5, -0, 3]);
  // on a Cortex-M4: VRINTA, LDA, BXNS undefined
  const m4 = await load({ asm: [fn('vrinta', '.inst.w 0xfeb80a60'), fn('lda', '.inst.w 0xe8d00faf'), fn('bxns', '.inst.n 0x4774')].join(''), part: 'stm32f401re' });
  for (const [name, re] of [['vrinta', /: undefined instruction 0xFEB8 0x0A60$/], ['lda', /: undefined instruction 0xE8D0 0x0FAF$/], ['bxns', /: undefined instruction 0x4774$/]]) {
    m4.cpu.log.length = 0;
    assert.throws(() => call(m4, name, [RAM], fpuOn), /did not return/);
    assert.match(m4.cpu.log[0].message, re, name);
  }
});
