// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq's PS program as a boot image, BOOT.bin (#4692): on an SD card, the board starts it at power-on, with no computer.
// Made from the program's ELF by Silinx alone, with no bootgen and no first-stage loader of Xilinx's. The SD card only: the
// QSPI flash is not written. The PL is not configured. Not tried on a board.
//
// What the chip's boot ROM does with it, and leaves (UG585 v1.15, "Boot and Configuration": BootROM Header, SD Card Boot, Post
// BootROM State): it reads BOOT.BIN from the root of the card's first partition (FAT16 or FAT32), checks the header, copies
// the image (at most 192 KB) to the on-chip memory at 0 and jumps to the header's start of execution (64-byte aligned, in
// it), in the Supervisor mode, the MMU and the caches off.
//
// The header's fields are UG585's, the same in AMD's UG1283 (Bootgen User Guide, "Zynq 7000 SoC Boot Header") and in an
// independent maker of these images, Antmicro's zynq-mkbootimage (BSD-2-Clause), both read to compare: no code of it here.
//
// What a wrong image does: a header the ROM refuses is a non-secure lockdown (UG585, "BootROM Error Codes"; the encryption
// word is 0): JTAG answers, a reset boots again. The ROM checks the header alone, not the image's bytes: a file cut short
// runs as it is. The stage writes registers of the SLCR and of the DDR controller and the DDR (the plan's bounds,
// planRefusal), all lost at power-off: not the QSPI flash, not the eFUSEs. The program itself may do anything, as over JTAG.
//
// The image: the program's bytes, then Silinx's first stage (STAGE below) and its table: what the JTAG load does
// (core/zynq-ps-load.js's plan, checked the same), in the same order: ps7_init's operations; for a program in the DDR its
// set-up, the words that try it, written then read back, and the program copied there; then the jump to its entry. A
// program of the on-chip memory is where it runs already: the stage is past its bytes, where its .bss or its stack may be
// afterwards (the startup zeroes the .bss, once the stage is done). A poll that never ends, a PLL not locked, a DDR
// not trained or a word read wrong, leaves the CPU there: the program does not start. Isomorphic module (browser + Node).
import { psLoadPlan } from './zynq-ps-load.js';
import { psBuildDir } from './zynq-ps-compile.js';
import { OCM } from './zynq-ps-memory.js';

/** The header's length: where the image is in the file (at 0x8C0 or past it, 64-byte aligned; 0x900 as UG585's table). */
export const BOOT_HEADER = 0x900;

/** The first stage's code, ARM state, its position any: its source is STAGE_SOURCE, assembled by test/zynq-ps-boot.test.js,
 *  which compares. Its table follows it: three words an entry, the first an address with the operation in its two low bits. */
export const STAGE = Object.freeze([
  0xF10E01D3, 0xE28F007C, 0xE8B0000E, 0xE3710001, 0x0A000015, 0xE2114003, 0xE3C11003, 0x05813000, 0x0AFFFFF8, 0xE3540002, 0x0A000005, 0x8A000009,
  0xE5914000, 0xE1C44002, 0xE1844003, 0xE5814000, 0xEAFFFFF0, 0xE5914000, 0xE0044002, 0xE1540003, 0x1AFFFFFB, 0xEAFFFFEB, 0xE4924004, 0xE4814004,
  0xE2533001, 0x1AFFFFFB, 0xEAFFFFE6, 0xE3A04000, 0xF57FF04F, 0xEE074F15, 0xEE074FD5, 0xF57FF04F, 0xF57FF06F, 0xE12FFF12]);
export const STAGE_SOURCE = `
  cpsid aif, #0x13            /* the Supervisor mode, its interrupts off */
  adr r0, table
next:
  ldmia r0!, {r1, r2, r3}
  cmn r1, #1                  /* 0xFFFFFFFF: the end, r2 the program's entry */
  beq done
  ands r4, r1, #3
  bic r1, r1, #3
  streq r3, [r1]              /* 0, a write: r3 */
  beq next
  cmp r4, #2
  beq poll
  bhi copy
  ldr r4, [r1]                /* 1, a mask: the bits of r2 to r3's */
  bic r4, r4, r2
  orr r4, r4, r3
  str r4, [r1]
  b next
poll:                         /* 2, a poll: until the bits of r2 are r3 */
  ldr r4, [r1]
  and r4, r4, r2
  cmp r4, r3
  bne poll
  b next
copy:                         /* 3, a copy: r3 words from r2 */
  ldr r4, [r2], #4
  str r4, [r1], #4
  subs r3, r3, #1
  bne copy
  b next
done:                         /* the instruction cache and the branch predictor invalidated */
  mov r4, #0
  dsb
  mcr p15, 0, r4, c7, c5, 0
  mcr p15, 0, r4, c7, c5, 6
  dsb
  isb
  bx r2
table:
`;
const OP = { write: 0, mask: 1, poll: 2, copy: 3 };
const ALL = 0xFFFFFFFF;

/** The table of a load plan (psLoadPlan's), its DDR segments' words at `from[i]` in the on-chip memory: [w0, w1, w2] entries.
 *  A mask's value within its mask, as loadPs writes it: the stage sets its third word whole. */
export function stageTable(plan, from) {
  const op = (o) => [(o.addr | OP[o.op]) >>> 0, o.mask >>> 0, (o.op === 'mask' ? o.value & o.mask : o.value) >>> 0];
  const { init: setUp = [], test = [] } = plan.ddr ?? {};
  return [...plan.init.map(op), ...setUp.map(op),
    ...test.map(([addr, value]) => op({ op: 'write', addr, mask: ALL, value })), ...test.map(([addr, value]) => op({ op: 'poll', addr, mask: ALL, value })),
    ...from.map((a, i) => [(plan.blocks[i].addr | OP.copy) >>> 0, a, plan.blocks[i].words.length]),
    [ALL, plan.entry, 0]];
}

/** The boot ROM's header of an image of `length` bytes started at `start`: 0x900 bytes (UG585, "BootROM Header"). */
function bootHeader(length, start) {
  const h = new DataView(new ArrayBuffer(BOOT_HEADER)), set = (a, v) => h.setUint32(a, v >>> 0, true);
  for (let a = 0; a < 0x20; a += 4) set(a, 0xEAFFFFFE);   // (the vectors of a program run in the flash, none here: each a wait)
  set(0x020, 0xAA995566);   // width detection
  set(0x024, 0x584C4E58);   // image identification
  // (0x028 the encryption status: none, 0x038 the load address: 0)
  set(0x02C, 0x01010000);   // the header's version (UG1283; the ROM does not read it)
  set(0x030, BOOT_HEADER);  // source offset
  set(0x034, length); set(0x03C, start); set(0x040, length);   // the image's length, its start of execution, its total length
  set(0x044, 1);            // the QSPI word, "hard-coded to 0x01"
  let sum = 0;
  for (let a = 0x020; a <= 0x044; a += 4) sum += h.getUint32(a, true);
  set(0x048, ~sum);
  for (let a = 0x0A0; a < 0x8A0; a += 8) set(a, ALL);   // the ROM's own register writes: none (an address of all ones ends them)
  return new Uint8Array(h.buffer);
}

const up = (n, to) => Math.ceil(n / to) * to;

/** The boot image of the program `elf` (psElf's result) of PS `ps` (nodePs): { bytes (BOOT.bin's), start (its first stage's
 *  address), length (the image's, in the on-chip memory) } or { error }. */
export function psBootImage({ elf, ps }) {
  const plan = psLoadPlan({ elf, ps });
  if (plan.error) return { error: plan.error };
  // (a program of the on-chip memory's bytes where they run; the DDR's one after another from 0, copied by the stage)
  let end = 0;
  const from = plan.blocks.map((b) => { const a = plan.ddr ? end : b.addr; end = Math.max(end, a + b.words.length * 4); return a; });
  const start = up(end, 64), table = stageTable(plan, plan.ddr ? from : []).flat();
  const length = up(start + (STAGE.length + table.length) * 4, 64), room = OCM.end - OCM.start;
  if (length > room) return { error: `the program's ${end} bytes and what starts it, ${length - start}, are more than the on-chip memory's ${room / 1024} KB, all that the chip's boot ROM loads` };
  const bytes = new Uint8Array(BOOT_HEADER + length), v = new DataView(bytes.buffer, BOOT_HEADER);
  bytes.set(bootHeader(length, start));
  const put = (at, words) => words.forEach((w, i) => v.setUint32(at + 4 * i, w, true));
  plan.blocks.forEach((b, i) => put(from[i], b.words));
  put(start, STAGE);
  put(start + 4 * STAGE.length, table);
  return { bytes, start, length };
}

/** Where a node's boot image is kept: beside its program's ELF. */
export const psBootPath = (node) => `${psBuildDir(node)}/out/BOOT.bin`;

/** The compile's line on the boot image `boot` (psBootImage's) of node `node`, or on why there is none. */
export const psBootLine = (node, boot) => (boot.error ? `${node.id}: no boot image: ${boot.error}.`
  : `${node.id}: its boot image ${psBootPath(node)}, ${boot.bytes.length} bytes: in the root of a microSD card (FAT), the board's boot jumper on SD, it starts the program at power-on (not proved on a board yet)`
    + `${node.psMap || node.psFn || node.psEmio ? '; it does not configure the PL, which this program uses: load both over JTAG for now' : ''}.`);
