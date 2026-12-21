// The Raspberry Pi Pico boards' C compiler (#9231, phase 1): @silinx/clang-arm's Thumb multilibs of the RP2040's Cortex-M0+
// (thumb/v6-m/nofp) and the RP2350's Cortex-M33 (thumb/v8-m.main/nofp), since its 22.1.0-6, as the Pico's build will link a
// program: compiled with no warning and linked with the core's picolibc and compiler-rt; the ELF's build attributes its
// core's (ARMv6-M in Thumb-1, ARMv8-M Mainline), its library calls those of soft float; and run (on the Cortex-M emulator's
// STM32F401 memory map, both cores' code being ARMv7-M's subset; the RP2040's and RP2350's own memories are the Pico's
// build's, phase 2): compiler-rt's 64-bit divisions against BigInt's, picolibc's sqrtf and soft float's operations against
// JavaScript's. Run in Node, clang-arm being a devDependency.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commands } from '@silinx/clang-arm';
import { clangRun, boot, callIn } from './stm32-lib.mjs';

/** The Pico's cores: their multilib's folder, clang's target and options, their ELF's build attributes (llvm-readobj's
 *  names: the Cortex-M0+'s ARMv6S-M, ARMv6-M with SVC; an ARMv8-M's Thumb "Permitted", derived from its architecture). */
const CORES = [
  { chip: 'RP2040', lib: 'thumb/v6-m/nofp', flags: ['--target=thumbv6m-none-eabi', '-mcpu=cortex-m0plus'], arch: 'ARM v6S-M', thumb: 'Thumb-1' },
  { chip: 'RP2350', lib: 'thumb/v8-m.main/nofp', flags: ['--target=thumbv8m.main-none-eabi', '-mcpu=cortex-m33'], arch: 'ARM v8-M Mainline', thumb: 'Permitted' },
];

const MAIN = `#include <math.h>
#include <stdint.h>
#include <stdio.h>
extern uint32_t _estack;
__attribute__((used, retain)) void halt(void) { __asm volatile ("bkpt #0"); }
typedef union { float f; uint32_t u; } F;
__attribute__((used, retain)) uint64_t udiv(uint64_t a, uint64_t b) { return a / b; }
__attribute__((used, retain)) uint64_t umod(uint64_t a, uint64_t b) { return a % b; }
__attribute__((used, retain)) int64_t sdiv(int64_t a, int64_t b) { return a / b; }
__attribute__((used, retain)) uint32_t fsqrt(uint32_t a) { F x = { .u = a }; x.f = sqrtf(x.f); return x.u; }
__attribute__((used, retain)) uint32_t fmuldiv(uint32_t a, uint32_t b) { F x = { .u = a }, y = { .u = b }; x.f = x.f * y.f / (y.f + 1.0f); return x.u; }
char buf[32];
__attribute__((used, retain)) int fmt(int a) { return snprintf(buf, sizeof buf, "%d", a); }
int main(void) { halt(); return 0; }
void reset(void) { main(); for (;;) { } }
__attribute__((section(".isr_vector"), used)) void (* const vectors[])(void) = { (void (*)(void)) &_estack, reset };
`;
// (the STM32F401's flash and SRAM, where the emulator's part has them; .data none the functions run read)
const LD = `ENTRY(reset)
MEMORY { FLASH (rx) : ORIGIN = 0x08000000, LENGTH = 512K
  RAM (rwx) : ORIGIN = 0x20000000, LENGTH = 96K }
SECTIONS {
  .isr_vector : { KEEP(*(.isr_vector)) } > FLASH
  .text : { *(.text*) *(.rodata*) } > FLASH
  /DISCARD/ : { *(.ARM.exidx*) }
  .data : { *(.data*) } > RAM AT > FLASH
  .bss (NOLOAD) : { *(.bss*) *(COMMON) } > RAM
  _estack = ORIGIN(RAM) + LENGTH(RAM);
}
`;

const decoder = new TextDecoder();
async function readobj(args, tree) {
  let out = '';
  await commands.readobj(args, tree, { stdout: (b) => { if (b) out += decoder.decode(b); } });
  return out;
}

/** MAIN built for `core`: { cc, ld (each step's { output, ok }), tree }. */
async function build(core) {
  const cc = await clangRun('clang', [...core.flags, '-mthumb', '-mfloat-abi=soft', '-O2', '-g', '-Wall', '-ffreestanding',
    '-ffunction-sections', '-fdata-sections', '-c', 'main.c', '-o', 'main.o'], { 'main.c': MAIN, 'm.ld': LD });
  const ld = await clangRun('ld.lld', ['-T', 'm.ld', '--gc-sections', 'main.o', `-L/usr/arm-none-eabi/lib/${core.lib}`,
    '--start-group', '-lc', '-lm', '-lclang_rt.builtins', '--end-group', '-o', 'main.elf'], cc.tree);
  return { cc, ld, tree: ld.tree };
}

for (const core of CORES) {
  test(`#9231 the ${core.chip}'s C (${core.lib}): compiled and linked with no warning, its ELF's attributes its core's, soft float's calls`, async () => {
    const { cc, ld, tree } = await build(core);
    assert.deepEqual([cc.ok, cc.output, ld.ok, ld.output], [true, '', true, ''], 'no message');
    const attrs = (await readobj(['--arch-specific', 'main.elf'], tree)).replace(/\s+/g, ' ');
    assert.match(attrs, new RegExp(`TagName: CPU_arch Description: ${core.arch} `));
    assert.match(attrs, /TagName: CPU_arch_profile Description: Microcontroller /);
    assert.match(attrs, new RegExp(`TagName: THUMB_ISA_use Description: ${core.thumb} `));
    const syms = await readobj(['--symbols', 'main.elf'], tree);
    for (const s of ['__aeabi_uldivmod', '__aeabi_ldivmod', '__aeabi_fmul', '__aeabi_fdiv', '__aeabi_fadd', 'sqrtf', 'snprintf'])
      assert.match(syms, new RegExp(`Name: ${s} `), s);
  });

  test(`#9231 the ${core.chip}'s C library run: compiler-rt's 64-bit divisions against BigInt's, sqrtf and soft float against JavaScript's`, async () => {
    const { tree } = await build(core);
    const mcu = boot(tree['main.elf'], 'stm32f401re');
    const words = (x) => [Number(x & 0xffffffffn), Number((x >> 32n) & 0xffffffffn)];
    const call = (f, a, b) => { const c = callIn(mcu, f, [...words(a), ...words(b)]); return BigInt(c.r[0] >>> 0) | (BigInt(c.r[1] >>> 0) << 32n); };
    const V = [1n, 3n, 7n, 10n, 0xffffffffn, 0x100000000n, 0x123456789abcdefn, 0x7fffffffffffffffn, 0xffffffffffffffffn];
    for (const a of [0n, ...V]) for (const b of V) {
      assert.equal(call('udiv', a, b), a / b, `${a} / ${b}`);
      assert.equal(call('umod', a, b), a % b, `${a} % ${b}`);
      const sa = BigInt.asIntN(64, a), sb = BigInt.asIntN(64, b);
      if (!(sa === -(2n ** 63n) && sb === -1n)) assert.equal(BigInt.asIntN(64, call('sdiv', a, b)), sa / sb, `${sa} / ${sb}`);
    }
    const fbits = (v) => new Uint32Array(new Float32Array([v]).buffer)[0];
    const f = (name, ...a) => callIn(mcu, name, a).r[0] >>> 0;
    for (const v of [0, 1, 2, 0.25, 3.14159, 1e-30, 123456.789, 1e30]) {
      assert.equal(f('fsqrt', fbits(v)), fbits(Math.sqrt(Math.fround(v))), `sqrtf(${v})`);
      const [x, y] = [Math.fround(v), Math.fround(v / 3 + 0.5)];
      assert.equal(f('fmuldiv', fbits(x), fbits(y)), fbits(Math.fround(Math.fround(x * y) / Math.fround(y + 1))), `${x} * ${y} / (${y} + 1)`);
    }
  });
}
