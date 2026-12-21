// The RP2350 part's boot, its boot ROM and its system blocks (#7038, phase 2; packages/silinx-cortexm/src/rp2350.js,
// rp2350-bootrom.js, uf2.js, rp2350-sys.js, rp2350-clocks.js): programs compiled by LLVM (@silinx/clang-arm) for the
// Cortex-M33 with the Pico SDK's smallest IMAGE_DEF, made into a UF2 file as picotool makes one (its RP2350-E10 block
// first), checked against the RP2350 datasheet and the SDK's headers: the UF2 reader; the boot (the IMAGE_DEF found,
// VTOR, MSP, MSPLIM 0; no image, a Non-secure one refused, said); the ROM's header and rom_table_lookup; its flash
// functions (erase, program as NOR flash does, the runtime-to-storage address, flash_op), get_sys_info, otp_access, one
// not emulated said; RESETS (a block held in reset reads 0, said); the clocks set up as the SDK does (FC0's count of
// clk_sys 150 MHz) and the core's time from them; the watchdog's reboot (REASON, its scratch kept) and the ROM's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, boot, toUf2, RP2350_H } from './rp2350-lib.mjs';
import { readUf2, uf2Missing, UF2_FAMILY } from '../packages/silinx-cortexm/src/uf2.js';
import { readElf } from '../packages/silinx-cortexm/src/image.js';
import { createRp2350 } from '../packages/silinx-cortexm/src/rp2350.js';

const run = (soc, ms = 5) => { soc.runTo(ms * 1e9); return soc; };

test('#7038 the UF2 reader: the blocks of a family, merged; the RP2350-E10 block ignored; not a UF2 file refused', async () => {
  const segments = [{ address: 0x10000000, bytes: Uint8Array.from({ length: 700 }, (_, i) => i & 0xff) }, { address: 0x10001000, bytes: new Uint8Array([1, 2, 3]) }];
  const uf2 = toUf2(segments);
  assert.equal(uf2.length, 512 * 5);
  const r = readUf2(uf2, { families: [UF2_FAMILY.rp2350ArmS, UF2_FAMILY.absolute] });
  assert.deepEqual(r.segments.map((s) => [s.address, s.bytes.length]), [[0x10000000, 700], [0x10001000, 3]]);
  assert.deepEqual([...r.segments[0].bytes], [...segments[0].bytes]);
  assert.deepEqual([[...r.families].sort(), r.blocks, r.ignored], [[UF2_FAMILY.absolute, UF2_FAMILY.rp2350ArmS], 5, 1]);
  assert.deepEqual(readUf2(uf2, { families: [UF2_FAMILY.rp2040] }).segments, []);
  assert.throws(() => readUf2(new Uint8Array(512)), /^Error: not a UF2 file \(block 0's magic numbers\)$/);
  assert.throws(() => readUf2(new Uint8Array(100)), /^Error: not a UF2 file \(100 bytes, not 512-byte blocks\)$/);
  assert.throws(() => createRp2350().loadUf2(toUf2(segments, { family: UF2_FAMILY.rp2040, errata: false })), /no block for the RP2350's Arm cores \(its families: 0xE48BFF56\)/);
});

test('#9288 a UF2 file with blocks missing refused, the first said; the blocks in any order, two programs in one file, no total: read', () => {
  const segments = [{ address: 0x10000000, bytes: Uint8Array.from({ length: 2048 }, (_, i) => i & 0xff) }];
  const uf2 = toUf2(segments), block = (i) => uf2.subarray(512 * i, 512 * (i + 1));   // (block 0: the RP2350-E10's; 1 to 8: the program's)
  const file = (...blocks) => { const f = new Uint8Array(512 * blocks.length); blocks.forEach((b, i) => f.set(b, 512 * i)); return f; };
  const all = Array.from({ length: 9 }, (_, i) => block(i));
  const why = (missing, first) => ({ message: `a UF2 file with ${missing} of its 8 blocks missing (the first, block ${first}): the file is cut short or damaged` });
  assert.throws(() => readUf2(file(...all.slice(0, 6))), why(3, 5), 'cut short');
  assert.throws(() => readUf2(file(...all.filter((_, i) => i !== 3))), why(1, 2), 'a hole');
  assert.throws(() => readUf2(file(...all.filter((_, i) => i !== 1))), why(1, 0), 'its first block');
  assert.throws(() => createRp2350().loadUf2(file(...all.slice(0, 6))), why(3, 5));
  assert.deepEqual(readUf2(file(...[...all].reverse())).segments, segments, 'in any order');
  // (an RP2040's program and an RP2350's of as many blocks, each numbered on its own)
  const pico = toUf2(segments, { family: UF2_FAMILY.rp2040, errata: false });
  const both = new Uint8Array(pico.length + uf2.length);
  both.set(pico); both.set(uf2, pico.length);
  assert.deepEqual(readUf2(both, { families: [UF2_FAMILY.rp2350ArmS] }).segments, segments);
  assert.throws(() => readUf2(both.subarray(0, both.length - 512)), { message: 'a UF2 file with 1 of its 16 blocks missing (the first, block 7): the file is cut short or damaged' });
  assert.equal(uf2Missing([{ number: 0, total: 0 }]), null);
  assert.equal(uf2Missing([{ number: 5, total: 2 }]), 'a UF2 file with 2 of its 2 blocks missing (the first, block 0): the file is cut short or damaged');
});

const BOOTED = `${RP2350_H}
uint32_t seen[4];
int main(void) {
  uint32_t vtor = REG(0xe000ed08), sp, lim, ctrl;
  __asm volatile ("mov %0, sp\\n mrs %1, msplim\\n mrs %2, control" : "=r"(sp), "=r"(lim), "=r"(ctrl));
  seen[0] = vtor; seen[1] = sp; seen[2] = lim; seen[3] = ctrl;
  return 0;
}`;

test('#7038 the boot: the UF2\'s image in the flash, its IMAGE_DEF found, VTOR at the flash, MSP from the vector table, MSPLIM 0, Thread mode, Secure, privileged', async () => {
  const soc = run(boot(await build({ c: BOOTED })));
  const { cpu, bus } = soc;
  assert.equal(cpu.halted?.pc, soc.sym('halt') & ~1);
  const seen = [0, 1, 2, 3].map((i) => bus.read(soc.sym('seen') + 4 * i, 4));
  assert.equal(seen[0], 0x10000000);
  assert.equal(seen[1], 0x20082000, 'main a leaf: the stack at the SRAM\'s top');
  assert.deepEqual(seen.slice(2), [0, 0]);
  assert.deepEqual(cpu.log, [], 'no message');
  // the ROM's header: 'Mu', version 2.4, the lookup at 0x16
  assert.deepEqual([bus.read(0x10, 1), bus.read(0x11, 1), bus.read(0x12, 1), bus.read(0x13, 1)], [0x4d, 0x75, 2, 4]);
  assert.equal(bus.read(0x16, 2) & 1, 1);
  // no bit-band on the M33: 0x22000000 is no memory
  assert.throws(() => bus.read(0x22000000, 4), /read of 0x22000000: no memory or device there/);
});

test('#7038 no image, or a Non-secure one: the boot ROM does not launch it, said', async () => {
  const empty = run(createRp2350());
  assert.match(empty.cpu.lockup.reason, /^no bootable image in the flash \(no PICOBIN block with an IMAGE_DEF in its first 4 KB\): the boot ROM would wait in BOOTSEL mode, which is not emulated$/);
  const soc = boot(await build({ c: BOOTED }));
  const f = soc.flash.bytes, view = new DataView(f.buffer);
  let at = -1;
  for (let i = 0; i < 4096; i += 4) if (view.getUint32(i, true) === 0x10210142) { at = i; break; }
  view.setUint32(at, 0x10110142, true);   // EXE_SECURITY: Non-secure
  soc.reset();
  run(soc);
  assert.match(soc.cpu.lockup.reason, /^the flash's image is a Non-secure executable \(IMAGE_TYPE 0x00001011 at 0x10000[0-9A-F]{3}\): the boot ROM does not launch it$/);
});

const ROM = `${RP2350_H}
typedef void *(*lookup_fn)(uint32_t code, uint32_t mask);
#define CODE(a, b) ((uint32_t)(a) | ((uint32_t)(b) << 8))
static void *rom(char a, char b) { return ((lookup_fn)(uintptr_t)*(volatile uint16_t *)0x16)(CODE(a, b), 4); }
static void *rom_data(char a, char b) { return ((lookup_fn)(uintptr_t)*(volatile uint16_t *)0x16)(CODE(a, b), 0x40); }
uint8_t page[256];
int32_t out[12];
uint32_t info[8];
int main(void) {
  for (int i = 0; i < 256; i++) page[i] = (uint8_t)(i ^ 0x5a);
  ((void (*)(void))rom('I', 'F'))();
  ((void (*)(void))rom('E', 'X'))();
  ((void (*)(uint32_t, uint32_t, uint32_t, uint8_t))rom('R', 'E'))(0x100000, 4096, 1u << 16, 0xd8);
  ((void (*)(uint32_t, const uint8_t *, uint32_t))rom('R', 'P'))(0x100000, page, 256);
  ((void (*)(void))rom('F', 'C'))();
  ((void (*)(void))rom('C', 'X'))();
  out[0] = REG(0x10100000);
  out[1] = REG(0x10100004);
  out[2] = ((int32_t (*)(uint32_t))rom('F', 'A'))(0x14100010);
  out[3] = ((int32_t (*)(uint32_t))rom('F', 'A'))(0x20000000);
  out[4] = ((int (*)(uint32_t *, uint32_t, uint32_t))rom('G', 'S'))(info, 8, 0x1 | 0x4);
  out[5] = (int32_t)(uintptr_t)rom('Z', 'Z');
  out[6] = rom_data('F', 'D') != 0;
  out[7] = ((int (*)(uint32_t *, uint32_t, uint32_t))rom('G', 'P'))(info + 6, 2, 0);
  out[8] = ((int (*)(uint32_t, uint32_t, uint32_t, uint8_t *))rom('F', 'O'))(0, 0x101100, 4096, 0);    /* erase, unaligned */
  out[9] = ((int (*)(uint32_t, uint32_t, uint32_t, uint8_t *))rom('F', 'O'))(1, 0x10100000, 4096, 0);   /* erase, runtime address */
  out[10] = REG(0x10100000);
  uint8_t otp[8];
  out[11] = ((int (*)(uint8_t *, uint32_t, uint32_t))rom('O', 'A'))(otp, 8, (1u << 17) | 0);
  return otp[2] | (otp[3] << 8);
}`;

test('#7038 the boot ROM\'s functions: rom_table_lookup, the flash erased and programmed, flash_op, get_sys_info, otp_access; one not emulated said', async () => {
  const soc = run(boot(await build({ c: ROM })));
  const { cpu, bus } = soc;
  assert.equal(cpu.halted?.pc, soc.sym('halt') & ~1);
  const out = Array.from({ length: 12 }, (_, i) => bus.read(soc.sym('out') + 4 * i, 4) | 0);
  assert.deepEqual(out.slice(0, 2), [0x59585b5a ^ 0, 0x5d5c5f5e].map((v) => v | 0), 'the page programmed, read through XIP');
  assert.deepEqual(out.slice(2, 8), [0x100010, -10, 5, 0, 1, -4]);
  assert.deepEqual(out.slice(8), [-11, 0, -1, 0]);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => bus.read(soc.sym('info') + 4 * i, 4)), [0x5, 1, 1, 0x2350, 0], 'CHIP_INFO and CPU_INFO (Arm)');
  assert.equal(cpu.r[0], 0x2350, 'the OTP\'s row 1');
  assert.deepEqual(cpu.log.map((m) => m.message), ['the boot ROM\'s get_partition_table_info is not emulated: it returns BOOTROM_ERROR_NOT_PERMITTED']);
  assert.equal(soc.flash.bytes[0x100000], 0xff, 'erased again by flash_op');
  // NOR flash: programming only clears bits (0xF0 over 0x3C: 0x30)
  soc.flash.bytes[0x200000] = 0x3c;
  bus.write(0x20010000, 1, 0xf0);
  for (let i = 1; i < 256; i++) bus.write(0x20010000 + i, 1, 0xff);
  assert.equal(soc.bootRom.flash(1, 0x200000, 256, 0x20010000), 0);
  assert.equal(soc.flash.bytes[0x200000], 0x30);
});

test('#7038 RESETS: a block held in reset reads 0 and ignores writes, said once; RESET_DONE; the clocks as the SDK sets them (FC0: clk_sys 150 MHz), the core\'s time from clk_sys', async () => {
  const c = `${RP2350_H}
uint32_t r[6];
int main(void) {
  r[0] = REG(RESETS + 8);
  REG(UART0 + 0x24) = 81;
  r[1] = REG(UART0 + 0x24);
  clocks_init();
  unreset(B_UART0 | B_TIMER0);
  REG(UART0 + 0x24) = 81;
  r[2] = REG(UART0 + 0x24);
  r[3] = REG(RESETS + 8);
  REG(CLOCKS + 0xa0) = 9;                       /* FC0: count clk_sys */
  while (!(REG(CLOCKS + 0xa4) & 0x10)) {}
  r[4] = REG(CLOCKS + 0xa8) >> 5;
  uint32_t t = now_us();
  for (volatile int i = 0; i < 1000; i++) {}
  r[5] = now_us() - t;
  return 0;
}`;
  const soc = run(boot(await build({ c })));
  const r = Array.from({ length: 6 }, (_, i) => soc.bus.read(soc.sym('r') + 4 * i, 4));
  assert.deepEqual(r.slice(0, 5), [1 << 28, 0, 81, (1 << 14) | (1 << 23) | (1 << 26) | (1 << 28), 150000], 'USBCTRL out of reset from the boot');
  assert.ok(r[5] > 10 && r[5] < 200, `a loop of 1000 at 150 MHz: ${r[5]} µs`);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), ['UART0 written while it is held in reset (RESETS->RESET\'s UART0): the write is lost'], 'said once for the block');
  assert.equal(soc.clocks.sys, 150e6);
  assert.equal(soc.psPerCycle, 1e12 / 150e6);
});

test('#7038 the watchdog\'s reboot (REASON FORCE, its scratch kept) and the boot ROM\'s reboot after its delay', async () => {
  const c = `${RP2350_H}
typedef void *(*lookup_fn)(uint32_t code, uint32_t mask);
int main(void) {
  uint32_t boots = ++REG(WATCHDOG + 0x0c + 8);    /* SCRATCH2: the boots */
  if (boots == 1) { REG(WATCHDOG + 0x0c) = 0x1234; REG(WATCHDOG) = 1u << 31; for (;;) {} }
  if (boots == 2) {
    REG(WATCHDOG + 0x0c + 4) = REG(WATCHDOG + 8);   /* SCRATCH1: REASON */
    clocks_init();
    ((int (*)(uint32_t, uint32_t, uint32_t, uint32_t))((lookup_fn)(uintptr_t)*(volatile uint16_t *)0x16)('R' | ('B' << 8), 4))(0, 2, 0, 0);
    for (;;) __asm volatile ("wfi");
  }
  return (int)REG(WATCHDOG + 8);
}`;
  const soc = boot(await build({ c }));
  run(soc, 10);
  const sc = (i) => soc.watchdog.scratch[i];
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual([sc(0), sc(1), sc(2), soc.cpu.r[0]], [0x1234, 2, 3, 0], 'FORCE after the trigger; REASON 0 after the ROM\'s reboot');
  assert.ok(soc.time > 2e9, 'the ROM\'s reboot after its 2 ms');
  assert.deepEqual(soc.cpu.log, []);
});

test('#7038 an ELF image loaded as a programmer writes it: the same boot', async () => {
  const elf = await build({ c: BOOTED });
  const soc = createRp2350();
  soc.load(readElf(elf));
  run(soc);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.equal(soc.bus.read(0x10000000, 4), 0x20082000, 'the vector table\'s SP at the flash\'s start');
});

test('#7038 the UF2 reader: picotool\'s RP2350-E10 block with no extension (an older picotool\'s, MicroPython 1.24\'s) ignored too', () => {
  const uf2 = toUf2([{ address: 0x10000000, bytes: new Uint8Array(256).fill(7) }]);
  new DataView(uf2.buffer).setUint32(8, 0x2000, true);   // (its flags: the family alone, no extension)
  new DataView(uf2.buffer).setUint32(32 + 256, 0, true);
  const r = readUf2(uf2);
  assert.deepEqual([r.segments.map((s) => s.address), r.ignored], [[0x10000000], 1]);
  const soc = createRp2350();
  soc.loadUf2(uf2);
  assert.deepEqual(soc.cpu.log, [], 'nothing left out of the flash');
});

test('#7038 the boot ROM as the Pico SDK 2.0 finds it: rom_table_lookup at 0x18 too; USBCTRL out of reset (SIE_CTRL\'s PULLDOWN_EN); a write to the ROM without effect; the DCP\'s init, its arithmetic said not emulated', async () => {
  const c = `${RP2350_H}
typedef void *(*lookup_fn)(uint32_t code, uint32_t mask);
uint32_t r[6];
int main(void) {
  r[0] = (uint32_t)(uintptr_t)((lookup_fn)(uintptr_t)*(volatile uint16_t *)0x18)('G' | ('S' << 8), 4);
  r[1] = (uint32_t)(uintptr_t)((lookup_fn)(uintptr_t)*(volatile uint16_t *)0x16)('G' | ('S' << 8), 4);
  r[2] = REG(0x5011004c);                /* SIE_CTRL: USBCTRL readable, its reset value */
  REG(0) = 0x12345678;                   /* the ROM: no effect, no fault */
  r[3] = REG(0);
  REG(CPACR) |= 3u << 8;                 /* CP4 */
  uint32_t v = 1;
  __asm volatile ("mrc p4, #0, %0, c0, c0, #1" : "=r"(v));
  r[4] = v;
  __asm volatile ("mcrr p4, #1, %0, %0, c0" :: "r"(v));
  return 0;
}`;
  const soc = run(boot(await build({ c })));
  const r = Array.from({ length: 5 }, (_, i) => soc.bus.read(soc.sym('r') + 4 * i, 4));
  assert.ok(r[0] && r[0] === r[1] && (r[0] & 1), 'the same function\'s address, Thumb');
  assert.deepEqual(r.slice(2), [0x8000, 0xf0000000, 0]);
  const [said, fault] = soc.cpu.log.map((m) => m.message);
  assert.match(said, /^the double-precision coprocessor's \(DCP, CP4\) instruction 0xEC4(\w) 0x(\w)410 is not emulated yet$/);
  assert.match(fault, /^UsageFault at 0x100[0-9A-F]{5}: an instruction CP4 has not 0xEC4\w 0x\w410$/);
  assert.equal(soc.cpu.log.length, 2);
});
