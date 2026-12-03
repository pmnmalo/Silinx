// An STM32's program loaded through its system bootloader over USART1 (#6647, phase 4; core/stm32-uart-boot.js, ST's
// AN3155): a C program built by @silinx/clang-arm loaded into the Blue Pill's STM32F103C8 (bootloader 2.2: Erase) and the
// STM32F401RE (3.1: Extended Erase) through a simulated bootloader (core/stm32-uart-boot-sim.js) in front of the
// Cortex-M emulator, verified, started by Go, and run. A second program over the first. A fake Web Serial port opened
// at 8E1. The failures said: no bootloader (BOOT0 at 0), another part, a program outside the flash, a NACK.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClang } from './stm32-lib.mjs';
import { stm32Elf } from '../core/stm32-compile.js';
import { uartBootUpload, bootUnits, bootSegments, addressBytes, BOOT, BOOT_PARTS } from '../core/stm32-uart-boot.js';
import { UartBootSim } from '../core/stm32-uart-boot-sim.js';
import { serialTransport } from '../core/stk500.js';
import { simulatedPort } from '../core/stk500-sim.js';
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
  return stm32Elf(r.elf, part);
}

const inFlash = (soc, img) => img.segments.every((s) => soc.mcu.flash.bytes.subarray(s.address - 0x08000000).subarray(0, s.bytes.length).every((b, i) => b === s.bytes[i]));
const sizeOf = (img) => img.segments.reduce((n, s) => n + s.bytes.length, 0);

test('the Blue Pill loaded through its bootloader 2.2 on a Web Serial port at 8E1: erased, written, verified, started', async () => {
  const img = await image('stm32f103c8', PROGRAM(F1_LED));
  const soc = createStm32('stm32f103c8'), boot = new UartBootSim(soc), port = simulatedPort(boot);
  const t = await serialTransport(port, 115200, { parity: 'even' });
  const log = [], phases = [];
  const r = await uartBootUpload(t, img, { part: 'stm32f103c8', log: (l) => log.push(l), onProgress: (p) => phases.push(p.phase) });
  await t.close();
  assert.deepEqual(port.opens, [{ baudRate: 115200, dataBits: 8, parity: 'even', stopBits: 1 }]);
  const pages = Math.ceil(sizeOf(img) / 1024);
  assert.deepEqual(r, { bytes: sizeOf(img), units: pages, version: 0x22, tries: 1 });
  assert.deepEqual(log, [
    'the STM32 bootloader 2.2 answered (PID 0x410)',
    `${sizeOf(img)} bytes loaded and verified (${pages} page${pages > 1 ? 's' : ''} erased), the program started: set BOOT0 back to 0 for it to start at the next reset`,
  ]);
  assert.deepEqual([...new Set(phases)], ['erase', 'write', 'verify']);
  assert.deepEqual([...new Set(boot.commands)], [BOOT.GET, BOOT.GET_ID, BOOT.ERASE, BOOT.WRITE, BOOT.READ, BOOT.GO]);
  assert.ok(inFlash(soc, img));
  soc.runTo(1e9);
  assert.equal(soc.pinLevel('PC13'), 0, 'the program runs: PC13 low');
  assert.ok(soc.bus.read(img.symbols.get('count').value, 4) > 1000);
  assert.deepEqual(soc.cpu.log.map((l) => l.message), []);
});

test('the STM32F401RE\'s bootloader 3.1: Extended Erase of its sector; a second program over the first', async () => {
  const img = await image('stm32f401re', PROGRAM(F4_LED)), soc = createStm32('stm32f401re');
  const boot = new UartBootSim(soc), log = [];
  const r = await uartBootUpload(boot, img, { part: 'stm32f401re', log: (l) => log.push(l) });
  assert.deepEqual({ ...r, bytes: 0 }, { bytes: 0, units: 1, version: 0x31, tries: 1 });
  assert.equal(log[0], 'the STM32 bootloader 3.1 answered (PID 0x433)');
  assert.ok(boot.commands.includes(BOOT.EXT_ERASE) && !boot.commands.includes(BOOT.ERASE));
  soc.runTo(1e9);
  assert.equal(soc.pinLevel('PA5'), 1);
  const img2 = await image('stm32f401re', PROGRAM(F4_LED).replace('count++', 'count += 2'));
  await uartBootUpload(new UartBootSim(soc), img2, { part: 'stm32f401re' });
  assert.ok(inFlash(soc, img2), 'the second program, its sector erased first');
  soc.runTo(soc.ps + 1e9);
  assert.equal(soc.bus.read(img2.symbols.get('count').value, 4) % 2, 0);
});

test('a bootloader that cannot load the program: each said', async () => {
  const img = await image('stm32f103c8', PROGRAM(F1_LED));
  const f1 = () => createStm32('stm32f103c8');
  await assert.rejects(uartBootUpload(new UartBootSim(f1(), { boot: false }), img, { part: 'stm32f103c8' }),
    { message: 'no STM32 bootloader answered after 5 tries: is the adapter on PA9 and PA10, the board\'s BOOT0 at 1 and its reset pressed? (8 data bits, even parity)' });
  await assert.rejects(uartBootUpload(new UartBootSim(createStm32('stm32f401re')), img, { part: 'stm32f103c8' }),
    { message: 'the board\'s part has the PID 0x433, not the project\'s STM32F103C8\'s (0x410)' });
  await assert.rejects(uartBootUpload(new UartBootSim(f1()), { segments: [{ address: 0x20000000, bytes: new Uint8Array(4) }] }, { part: 'stm32f103c8' }),
    { message: 'the program\'s segment at 0x20000000 (4 bytes) is not in the part\'s flash (0x08000000, 64 KB)' });
  await assert.rejects(uartBootUpload(new UartBootSim(f1()), img, { part: 'stm32f030' }), { message: 'no STM32 bootloader for the part stm32f030' });
  // a write the bootloader refuses: a flash not erased where the program goes (its erase skipped)
  const soc = f1(), boot = new UartBootSim(soc);
  soc.mcu.flash.bytes.fill(0);
  boot.erase = function* () { this.send(0x79); const [n] = yield 1; yield n + 2; this.send(0x79); };   // (acknowledged, nothing erased)
  await assert.rejects(uartBootUpload(boot, img, { part: 'stm32f103c8' }), { message: `writing ${Math.min(256, bootSegments(img, 65536)[0].bytes.length)} bytes at 0x08000000: the bootloader refused it (NACK)` });
});

test('the protocol\'s pieces: the addresses\' checksums, the erase units, the segments padded', () => {
  assert.deepEqual(addressBytes(0x08000000), [0x08, 0, 0, 0, 0x08]);
  assert.deepEqual(addressBytes(0x08000100), [0x08, 0, 0x01, 0, 0x09]);
  const seg = (address, n) => ({ address, bytes: new Uint8Array(n) });
  assert.deepEqual(bootUnits(BOOT_PARTS.stm32f103c8, [seg(0x080003fe, 4), seg(0x08002000, 1)]), [0, 1, 8]);
  assert.deepEqual(bootUnits(BOOT_PARTS.stm32f401re, [seg(0x08000000, 0x4001), seg(0x08020000, 4)]), [0, 1, 5]);
  const s = bootSegments({ segments: [seg(0x100, 5), seg(0, 4)] }, 65536);
  assert.deepEqual(s.map((x) => [x.address, x.bytes.length, x.bytes[5] ?? null]), [[0x08000000, 4, null], [0x08000100, 8, 0xff]]);
});
