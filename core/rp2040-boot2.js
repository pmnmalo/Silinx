// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The RP2040's second stage boot, boot2, of a C program of the Raspberry Pi Pico (#9231; the RP2040's datasheet, 2.8.1):
// the bootrom copies the flash's first 256 bytes to the SRAM (0x20041F00), checks their CRC-32 (the last 4 bytes, over the
// first 252) and runs them, which set up the flash's execute in place (XIP) and enter the program by its vector table at
// 0x10000100. Silinx's own, written as the Pico SDK's boot2_generic_03h does it (BSD-3-Clause; none of its code here): the
// SSI in serial SPI, the flash read by its 03h command (any flash chip takes it), 24-bit addresses, 32-bit frames,
// clk_sys / 4. Its assembly (BOOT2_SOURCE) is kept with its machine code (BOOT2_CODE, Thumb-1), which
// test/rp2040-compile.test.js assembles again with clang-arm; the build writes its 256 bytes with their CRC (boot2Bytes).
// Isomorphic ES module, no DOM, no imports.

/** boot2's assembly (Thumb-1, the Cortex-M0+'s): run from the SRAM, its code position-independent. */
export const BOOT2_SOURCE = `/* Silinx's boot2 of the RP2040 (#9231): the flash read by its 03h command, in serial SPI, at clk_sys / 4 */
    .syntax unified
    .cpu cortex-m0plus
    .thumb
    .section .text
    .global _boot2
    .type _boot2, %function
_boot2:
    push {lr}
    ldr r3, =0x18000000      /* XIP_SSI */
    movs r1, #0
    str r1, [r3, #0x08]      /* SSIENR: the SSI off while it is set up */
    movs r1, #4
    str r1, [r3, #0x14]      /* BAUDR: clk_sys / 4 */
    ldr r1, =0x001f0300
    str r1, [r3, #0x00]      /* CTRLR0: 32-bit frames (DFS_32 31), EEPROM read (TMOD 3), serial SPI */
    movs r1, #0
    str r1, [r3, #0x04]      /* CTRLR1: one frame (NDF 0) */
    ldr r1, =0x03000218
    ldr r2, =0x180000f4
    str r1, [r2]             /* SPI_CTRLR0: command 03h (XIP_CMD), an 8-bit command (INST_L 2), 24-bit address (ADDR_L 6) */
    movs r1, #1
    str r1, [r3, #0x08]      /* SSIENR: on; the flash now read at 0x10000000 */
    pop {r0}
    cmp r0, #0               /* run by the bootrom: lr 0, the program entered by its vector table */
    beq 1f
    bx r0
1:  ldr r0, =0x10000100      /* the program's vector table, after boot2 */
    ldr r1, =0xe000ed08      /* VTOR */
    str r0, [r1]
    ldmia r0, {r0, r1}       /* its stack's top, its reset */
    msr msp, r0
    bx r1
    .ltorg
`;

/** BOOT2_SOURCE's machine code, as clang-arm assembles it (76 bytes, its literal pool included). */
export const BOOT2_CODE = '00b50c4b00219960042159610a4919600021596009490a4a11600121996001bc002800d0004707480749086003c880f3'
  + '088808470000001800031f0018020003f40000180001001008ed00e0';

/** The CRC-32 the bootrom checks boot2 by: polynomial 0x04C11DB7, initial 0xFFFFFFFF, its bits not reflected, no final
 *  XOR (CRC-32/MPEG-2). */
export function crc32Mpeg2(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) {
    crc ^= b << 24;
    for (let i = 0; i < 8; i++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
  }
  return crc >>> 0;
}

/** boot2's 256 bytes in the flash: its code, zeros to 252 bytes, its CRC-32 (little-endian). */
export function boot2Bytes(code = BOOT2_CODE) {
  const out = new Uint8Array(256);
  for (let i = 0; i < code.length; i += 2) out[i / 2] = parseInt(code.slice(i, i + 2), 16);
  new DataView(out.buffer).setUint32(252, crc32Mpeg2(out.subarray(0, 252)), true);
  return out;
}
