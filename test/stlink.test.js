// The STM32 boards programmed by an ST-Link over WebUSB (#6647, phase 4; core/stlink.js, core/stm32-program.js): a C
// program built by @silinx/clang-arm written into each part's flash through a simulated probe (core/stlink-sim.js, in
// front of the Cortex-M emulator: its bus as the probe's, its halting debug, its flash interface), then run: the Blue
// Pill's STM32F103C8 through an ST-Link V2 dongle (the F1's pages, by halfwords), the Nucleo's STM32F401RE through its
// ST-Link/V2-1 (the F4's sectors, by words). A second program replaces the first. The probe's and the board's failures
// are said as they are: a V3, an old firmware, a busy probe, no target, another part, a program outside the flash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClang } from './stm32-lib.mjs';
import { stm32Elf } from '../core/stm32-compile.js';
import { openStLink, parseVersion, targetVoltage, STLINK_FILTERS, CMD, DBG, MODE } from '../core/stlink.js';
import { programStm32, eraseUnits, flashSegments } from '../core/stm32-program.js';
import { StLinkSim } from '../core/stlink-sim.js';
import { createStm32 } from '../packages/silinx-cortexm/src/index.js';

const PROGRAM = (pin) => `#include "stm32.h"
volatile uint32_t count;
int main(void) {
${pin}
  for (;;) count++;
}
`;
const F1_LED = '  RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;\n  GPIOC->CRH = (GPIOC->CRH & ~(GPIO_CRH_MODE13 | GPIO_CRH_CNF13)) | GPIO_CRH_MODE13_1;\n  GPIOC->BSRR = GPIO_BSRR_BR13;';
const F4_LED = '  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;\n  GPIOA->MODER |= GPIO_MODER_MODER5_0;\n  GPIOA->BSRR = GPIO_BSRR_BS5;';

async function image(part, c) {
  const r = await buildClang(part, { 'node/main.c': c });
  assert.deepEqual([...r.errors, ...r.warnings], [], 'built with no errors or warnings');
  const img = stm32Elf(r.elf, part);
  assert.equal(img.error, undefined);
  return img;
}

/** The image programmed through a simulated probe on a blank part: the part, the probe, the result, the log. */
async function flash(part, img, simOptions = {}, soc = createStm32(part)) {
  const sim = new StLinkSim(soc, simOptions), log = [], progress = [];
  const link = await openStLink(sim);
  const r = await programStm32(link, img, { part, log: (l) => log.push(l), onProgress: (p) => progress.push(p.phase) });
  return { soc, sim, r, log, phases: [...new Set(progress)] };
}

const flashBytes = (soc, img) => img.segments.every((s) => soc.mcu.flash.bytes.subarray(s.address - 0x08000000, s.address - 0x08000000 + s.bytes.length).every((b, i) => b === s.bytes[i]));

test('the Blue Pill programmed by an ST-Link V2 dongle: its pages erased, halfwords written, verified, run', async () => {
  const img = await image('stm32f103c8', PROGRAM(F1_LED));
  const { soc, sim, r, log, phases } = await flash('stm32f103c8', img, { product: 0x3748, jtag: 37 });
  const bytes = img.segments.reduce((n, s) => n + s.bytes.length, 0), pages = Math.ceil(bytes / 1024);
  assert.deepEqual(log, [
    'ST-Link/V2 (firmware V2J37)',
    'STM32F103C8 found (DP IDCODE 0x1BA01477, DEV_ID 0x410, revision 0x2003), 64 KB of flash',
    `${bytes} bytes programmed and verified (${pages} page${pages > 1 ? 's' : ''} erased)`,
  ]);
  assert.deepEqual({ ...r, bytes: 0 }, { bytes: 0, units: pages, part: 'STM32F103C8', devId: 0x410, rev: 0x2003, flash: 65536 });
  assert.deepEqual(phases, ['erase', 'program', 'verify']);
  assert.ok(flashBytes(soc, img), 'the flash holds the program');
  assert.ok(sim.commands.some(([a, b]) => a === CMD.DEBUG && b === DBG.WRITEMEM_16BIT), 'the F1 programmed by halfwords');
  assert.ok(!sim.commands.some(([a, b]) => a === CMD.DEBUG && b === DBG.WRITEMEM_32BIT), 'no word writes');
  assert.equal(soc.cpu.halted, null, 'the core runs after its reset');
  assert.equal(soc.bus.read(0x40022010, 4), 0x80, 'the flash locked again');
  soc.runTo(1e9);
  assert.equal(soc.pinLevel('PC13'), 0, 'the program drives the LED (PC13 low)');
  assert.ok(soc.bus.read(img.symbols.get('count').value, 4) > 1000, 'its loop counts');
  assert.deepEqual(soc.cpu.log.map((l) => l.message), [], 'the run said nothing');
});

test('the Nucleo-F401RE programmed by its ST-Link/V2-1: its sector erased, words written; a second program replaces it', async () => {
  const img = await image('stm32f401re', PROGRAM(F4_LED));
  const { soc, sim, r, log } = await flash('stm32f401re', img, { product: 0x374b, mode: MODE.DFU });
  const bytes = img.segments.reduce((n, s) => n + s.bytes.length, 0);
  assert.deepEqual(log, [
    'ST-Link/V2-1 (firmware V2J37)',
    'STM32F401RE found (DP IDCODE 0x2BA01477, DEV_ID 0x433, revision 0x1001), 512 KB of flash',
    `${bytes} bytes programmed and verified (1 sector erased)`,
  ]);
  assert.equal(r.units, 1);
  assert.deepEqual(sim.commands[2], [CMD.DFU, 0x07], 'the probe left its DFU mode first');
  assert.ok(sim.commands.some(([a, b]) => a === CMD.DEBUG && b === DBG.WRITEMEM_32BIT));
  assert.ok(!sim.commands.some(([a, b]) => a === CMD.DEBUG && b === DBG.WRITEMEM_16BIT), 'no halfword writes');
  assert.equal(soc.bus.read(0x40023c10, 4), 0x80000000, 'locked again');
  soc.runTo(1e9);
  assert.equal(soc.pinLevel('PA5'), 1, 'LD2 (PA5) on');

  // the same board programmed again with another program: the old one erased under it
  const img2 = await image('stm32f401re', PROGRAM(F4_LED).replace('count++', 'count += 2'));
  const again = await flash('stm32f401re', img2, { product: 0x374b }, soc);
  assert.ok(flashBytes(soc, img2), 'the new program in the flash');
  assert.equal(again.r.units, 1);
  soc.runTo(soc.ps + 1e9);
  assert.equal(soc.bus.read(img2.symbols.get('count').value, 4) % 2, 0, 'the new program runs');
});

test('a probe or a board that cannot be programmed: each said', async () => {
  const img = await image('stm32f103c8', PROGRAM(F1_LED));
  const tryFlash = (part, sim) => openStLink(sim).then((link) => programStm32(link, img, { part }));
  const f1 = () => createStm32('stm32f103c8');
  await assert.rejects(tryFlash('stm32f103c8', new StLinkSim(f1(), { product: 0x374e })), { message: 'ST-Link: an ST-Link V3 is not driven by Silinx yet: program the board with STM32CubeProgrammer, or from the local server (OpenOCD)' });
  await assert.rejects(tryFlash('stm32f103c8', new StLinkSim(f1(), { jtag: 12 })), { message: 'ST-Link: its firmware (V2J12) is too old (API v2\'s transfer statuses need V2J15): update it with ST\'s ST-LinkUpgrade (STSW-LINK007)' });
  await assert.rejects(tryFlash('stm32f103c8', new StLinkSim(f1(), { product: 0x3748, jtag: 21 })), { message: 'ST-Link: its firmware (V2J21) has no 16-bit transfers: update it with ST\'s ST-LinkUpgrade (STSW-LINK007), V2J26 or later' });
  await assert.rejects(tryFlash('stm32f103c8', new StLinkSim(f1(), { busy: true })), { message: 'ST-Link: not opened (Access denied): is another program (STM32CubeProgrammer, OpenOCD) using it?' });
  await assert.rejects(tryFlash('stm32f103c8', new StLinkSim(null)), { message: 'ST-Link: SWD not entered: no target connected' });
  await assert.rejects(tryFlash('stm32f103c8', new StLinkSim(createStm32('stm32f401re'))), { message: 'the board\'s part is an STM32F401xD/E, not the project\'s STM32F103C8 (DEV_ID 0x410)' });
  const sram = { segments: [{ address: 0x20000000, bytes: new Uint8Array(8) }] };
  await assert.rejects(openStLink(new StLinkSim(f1())).then((l) => programStm32(l, sram, { part: 'stm32f103c8' })), { message: 'the program\'s segment at 0x20000000 (8 bytes) is not in the part\'s flash (0x08000000, 64 KB)' });

  // a target whose voltage reads low: warned, programmed all the same (a clone probe may not measure it)
  const low = await flash('stm32f103c8', img, { volts: 0.4 });
  assert.equal(low.log[1], 'warning: the target\'s voltage reads 0.40 V: is the board powered?');
});

test('#10223 the probe\'s resets: AIRCR\'s SYSRESETREQ the software\'s, NRST the pin\'s; the part\'s peripherals reset, RCC_CSR\'s flags and BDCR kept', async () => {
  const CSR = 0x40023874, BDCR = 0x40023870, AHB1ENR = 0x40023830, FLAGS = { por: 0x0e000000, sft: 1 << 28 };
  const soc = createStm32('stm32f401re'), link = await openStLink(new StLinkSim(soc));
  const read = () => [CSR, BDCR, AHB1ENR].map((a) => soc.bus.read(a, 4));
  const use = () => { soc.bus.write(AHB1ENR, 4, 1); soc.bus.write(BDCR, 4, 0x8101); };
  use();
  await link.writeReg(0xe000ed0c, 0x05fa0004);
  assert.deepEqual(read(), [FLAGS.por | FLAGS.sft, 0x8101, 0]);
  soc.bus.write(CSR, 4, 1 << 24);   // RMVF
  use();
  await link.xfer(Uint8Array.of(CMD.DEBUG, DBG.APIV2_DRIVE_NRST, 0), 2);
  assert.deepEqual(read(), [1 << 26, 0x8101, 0], 'PINRSTF alone');
  assert.deepEqual(soc.cpu.log, []);
});

test('the protocol\'s pieces: the version, the voltage, the USB filters, the erase units, the flash alias', () => {
  assert.deepEqual(parseVersion([0x26, 0x47, 0x83, 0x04, 0x48, 0x37]), { stlink: 2, jtag: 25, swim: 7, vendor: 0x0483, product: 0x3748 });
  assert.equal(targetVoltage([0x18, 0x06, 0, 0, 0x34, 0x08, 0, 0]).toFixed(2), '3.23');
  assert.deepEqual(STLINK_FILTERS.map((f) => f.productId.toString(16)), ['3748', '374b', '3752', '374e', '374f', '3753', '3754']);
  const seg = (address, n) => ({ address, bytes: new Uint8Array(n) });
  assert.deepEqual(eraseUnits('f4', [seg(0x08000000, 0x4001), seg(0x08010000, 4)], 512 * 1024).map((u) => u.index), [0, 1, 4]);
  assert.deepEqual(eraseUnits('f1', [seg(0x080003fe, 4)], 64 * 1024).map((u) => u.index), [0, 1]);
  assert.deepEqual(flashSegments({ segments: [seg(0x100, 4), seg(0, 8)] }, 65536).map((s) => s.address), [0x08000000, 0x08000100]);
  assert.throws(() => flashSegments({ segments: [] }, 65536), { message: 'the program has nothing to write into the flash' });
});
