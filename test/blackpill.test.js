// The Black Pill (#10122): WeAct Studio's MiniSTM32F4x1 V3.1, its STM32F411CE. Its description and its circuit part against
// WeAct's schematic (its rows P1 and P2, pin by pin); the F411 on the emulator (packages/silinx-cortexm) against RM0383: 100 MHz
// from its 25 MHz crystal with 3 wait states and no message, too few said, the F401's same clock over its limits, the PLL's
// range, USART1 on PA15 (AF7), SPI5 not simulated, its identity; its header, its memories and its vector table; its starter built with
// no warning, its LED on at 0; its KEY floating until pressed, read with the pin's pull-up; its programming's tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clangRun, runC } from './stm32-lib.mjs';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { nodeStm32 } from '../core/bench-plan.js';
import { stm32Starter, processorProject } from '../core/processor-board.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { systemPlan } from '../core/bench-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { STM32_PARTS, IRQ_F4 } from '../core/stm32-parts.js';
import { stm32F4Header, STM32F4_H } from '../core/stm32-header-f4.js';
import { stm32LinkerScript, stm32SilinxFiles } from '../core/stm32-compile.js';
import { stm32OpenocdScript } from '../core/stm32-openocd.js';
import { BOOT_PARTS } from '../core/stm32-uart-boot.js';
import { MCU_CHIP, mcuWiring } from '../core/board-chip-mcu.js';
import { assignStm32Pins } from '../core/reactive-c-stm32.js';
import { createStm32, PART_PINS } from '../packages/silinx-cortexm/src/index.js';

const MS = 1e9;
const ID = 'blackpill';
const PART = BOARD_PARTS.find((p) => p.type === ID);
const node = { id: 'bp', kind: 'mcu', board: ID, firmware: 'bp/build/bp.hex', interfaces: [] };
const sys = normalizeSystem({ name: 's', nodes: [node], links: [] });

// (WeAct's schematic V3.1: its headers P1 and P2, from pin 1)
const P1 = ['5V', 'GND', '3V3', 'PB10', 'PB2', 'PB1', 'PB0', 'PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', 'NRST', 'PC15', 'PC14', 'PC13', 'VBAT'];
const P2 = ['PB12', 'PB13', 'PB14', 'PB15', 'PA8', 'PA9', 'PA10', 'PA11', 'PA12', 'PA15', 'PB3', 'PB4', 'PB5', 'PB6', 'PB7', 'PB8', 'PB9', '5V', 'GND', '3V3'];

test('#10122 its description and its circuit part: its rows P1 and P2 as the schematic, 0.6 inch apart; its LED, its KEY, its crystal', () => {
  const b = mcuBoard(ID), row = (c) => PART.pins.filter((p) => p.conn === c).sort((x, y) => x.no - y.no);
  assert.deepEqual([row('P1').map((p) => p.name), row('P2').map((p) => p.name)], [P1, P2]);
  assert.deepEqual([[...new Set(row('P1').map((p) => p.dy))], [...new Set(row('P2').map((p) => p.dy))]], [[-6], [0]]);
  assert.deepEqual([b.mcu, b.clockHz, b.hse.hz, b.led, b.ledOn, b.buttons], ['STM32F411CE', 100e6, 25e6, 'PC13', 0, { KEY: 'PA0' }]);
  assert.deepEqual([...b.pins].sort(), [...P1, ...P2].filter((n) => /^P[A-C]\d/.test(n)).sort(), 'each port pin of its rows');
  assert.deepEqual(PART.pins.filter((p) => p.dir === 'nc').map((p) => p.name), ['NRST', 'VBAT']);
  assert.deepEqual(PART_PINS.stm32f411ce.filter((p) => !b.pins.includes(p)), ['PA13', 'PA14', 'PH0', 'PH1']);
});

const MHZ = (n, latency) => `#include "stm32.h"
int main(void) {
  RCC->CR |= RCC_CR_HSEON;
  while (!(RCC->CR & RCC_CR_HSERDY)) { }
  RCC->APB1ENR |= RCC_APB1ENR_PWREN;
  PWR->CR |= 3UL << 14;
  FLASH->ACR = ${latency}UL | FLASH_ACR_PRFTEN | FLASH_ACR_ICEN | FLASH_ACR_DCEN;
  RCC->PLLCFGR = 25 | (${2 * n}UL << 6) | RCC_PLLCFGR_PLLSRC | (4UL << 24);
  RCC->CFGR = RCC_CFGR_PPRE1_DIV2;
  RCC->CR |= RCC_CR_PLLON;
  while (!(RCC->CR & RCC_CR_PLLRDY)) { }
  RCC->CFGR |= RCC_CFGR_SW_PLL;
  while ((RCC->CFGR & RCC_CFGR_SWS) != RCC_CFGR_SWS_PLL) { }
  __BKPT();
  return 0;
}
`;
const HSE = { hse: { hz: 25e6 } };
const said = (soc) => soc.cpu.log.map((l) => l.message);

test('#10122 the STM32F411 at 100 MHz from its 25 MHz crystal, 3 wait states (RM0383, table 5): no message; 2 are too few; a VCO under 100 MHz, a clock past 100 MHz said', async () => {
  const at = async (n, ws) => { const soc = await runC('stm32f411ce', MHZ(n, ws), HSE); soc.runTo(5e9); assert.equal(soc.cpu.halted?.reason, 'breakpoint'); return soc; };
  const soc = await at(100, 3);
  assert.deepEqual(soc.rcc.clocks, { sysclk: 100e6, hclk: 100e6, pclk1: 50e6, pclk2: 100e6, tim1: 100e6, tim2: 100e6 });
  assert.deepEqual(said(soc), []);
  assert.deepEqual(said(await at(100, 2)), ['HCLK at 100 MHz needs 3 flash wait states (FLASH->ACR\'s LATENCY), it has 2: the part would fetch wrong instructions']);
  // (its table's limits: 64 MHz with 1, 90 MHz with 2; the F401's are 60 and 84)
  assert.deepEqual([said(await at(64, 1)), said(await at(90, 2))], [[], []]);
  assert.deepEqual(said(await at(60, 1)), [], 'a VCO of 120 MHz: in the F411\'s range (the F401\'s is from 192 MHz)');
  assert.deepEqual(said(await at(45, 1)), ['the PLL\'s VCO at 90 MHz (× PLLN) is out of its range, 100 to 432 MHz']);
  assert.ok(said(await at(108, 3)).includes('SYSCLK at 108 MHz, past the STM32F411CE\'s 100 MHz'));
});

test('#10122 USART1 on PA15 (AF7, its data sheet\'s table 9), which the F401 has not; SPI5 reads 0, said; its identity', async () => {
  const c = '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;\n  RCC->APB2ENR |= RCC_APB2ENR_USART1EN | RCC_APB2ENR_SPI5EN;\n'
    + '  GPIOA->AFR[1] |= 7UL << 28;\n  GPIOA->MODER = (GPIOA->MODER & ~(3UL << 30)) | (2UL << 30);\n  USART1->BRR = 139;\n  USART1->CR1 = USART_CR1_UE | USART_CR1_TE;\n  USART1->DR = 0x41;\n'
    + '  while (!(USART1->SR & USART_SR_TC)) { }\n  SPI5->CR1 = 4;\n  __BKPT();\n  return 0;\n}\n';
  const soc = await runC('stm32f411ce', c, HSE);
  soc.runTo(5e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.ok(soc.changes.filter(([p]) => p === 'PA15').length > 4, 'the character\'s bits on PA15');
  assert.deepEqual(said(soc), ['SPI5 is not modelled yet: its registers read 0 and ignore writes (at 0x40015000)']);
  assert.equal(soc.bus.read(0xe0042000, 4) & 0xfff, 0x431, 'DBGMCU_IDCODE\'s DEV_ID (RM0383)');
  assert.equal(soc.bus.read(0x1fff7a22, 2), 512, 'F_SIZE, in KB');
  assert.equal(createStm32('stm32f411ce').part.sram, 128 * 1024);
});

test('#10122 its header, its vectors and its linker script; the STM32F401RE\'s header as it was', () => {
  const h = stm32F4Header('stm32f411ce');
  for (const l of ['#define STM32F411xE', '  SPI5_IRQn = 85,', '#define SPI5   ((SPI_TypeDef *) SPI5_BASE)', '#define RCC_APB2ENR_SPI5EN (1UL << 20)']) assert.ok(h.includes(`${l}\n`), l);
  assert.ok(!/STM32F401|RM0368/.test(h) && !/SPI5|STM32F411/.test(STM32F4_H));
  assert.deepEqual([IRQ_F4.length, STM32_PARTS.stm32f411ce.irqs.length, STM32_PARTS.stm32f411ce.irqs[85]], [85, 86, 'SPI5']);
  assert.match(stm32LinkerScript('stm32f411ce'), /LENGTH = 512K\n.*LENGTH = 128K/);
  assert.equal(stm32SilinxFiles('stm32f411ce')['stm32f4.h'], h);
});

/** `c` built for the board (no error, no warning) and emulated on its bench: { sim, boards }. */
async function emulate(c) {
  const prog = nodeStm32(node, ['bp/main.c']), r = await buildStm32Node(node, prog, async () => c, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { bp: { name: node.firmware, data: r.hex } } }, boards = emulationBoards(sys, inputs);
  const { sim } = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(sim, boards);
  return { sim, boards, lines: r.lines };
}

test('#10122 its starter: built with no warning, its LED off its first half second, then lit (PC13 at 0)', async () => {
  const files = processorProject({ name: 'p', files: [] }, ID).writes;
  assert.ok(files.some((w) => w.path === 'blackpill/main.c' && w.text === stm32Starter(ID)));
  assert.ok(stm32Starter(ID).includes('RCC->AHB1ENR |= RCC_AHB1ENR_GPIOCEN;') && stm32Starter(ID).includes('SysTick_Config(16000000 / 1000)'));
  const { sim, boards, lines } = await emulate(stm32Starter(ID));
  assert.ok(lines.includes('  RAM: 4 of 131072 bytes (0%), its static data (its global variables)'), lines.join('\n'));
  sim.run(400 * MS); boardStates(sim, boards, 0, 400 * MS); sim.run(490 * MS);
  assert.deepEqual(((s) => [s.led, s.pins.PC13])(boardStates(sim, boards, 400 * MS, 490 * MS).bp), [0, 1]);
  sim.run(510 * MS); boardStates(sim, boards, 490 * MS, 510 * MS); sim.run(900 * MS);
  assert.deepEqual(((s) => [Math.round(s.led * 100) / 100, s.pins.PC13])(boardStates(sim, boards, 510 * MS, 900 * MS).bp), [1, 0]);
});

test('#10122 its KEY on PA0: with the pin\'s pull-up 1 released, 0 pressed; with none, the released pin floats', async () => {
  const c = (pull) => `#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n${pull}  GPIOC->BSRR = 1UL << 13;\n  GPIOC->MODER |= 1UL << 26;\n`
    + '  for (;;) GPIOC->BSRR = (GPIOA->IDR & 1UL) ? 1UL << 13 : 1UL << 29;\n}\n';
  const { sim, boards } = await emulate(c('  GPIOA->PUPDR |= 1UL;\n'));
  assert.deepEqual(boards[0].inputs.filter((i) => i.kind === 'btn'), [{ pin: 'PA0', kind: 'btn', activeLow: true, name: 'KEY', float: true }]);
  const led = (ms) => { sim.run((ms - 5) * MS); boardStates(sim, boards, (ms - 10) * MS, (ms - 5) * MS); sim.run(ms * MS); return Math.round(boardStates(sim, boards, (ms - 5) * MS, ms * MS).bp.led); };
  assert.equal(led(10), 0, 'released');
  setBoardInput(sim, boards[0], 'PA0', 1);
  assert.equal(led(20), 1, 'pressed: lit');
  setBoardInput(sim, boards[0], 'PA0', 0);
  assert.equal(led(30), 0, 'released again');
  const pa0 = (e) => { e.sim.run(5 * MS); return e.sim.nodes.get('bp').node.engine.value('PA0'); };   // (the part's own level: the bench's leaves a pull out)
  const pulled = await emulate(c('  GPIOA->PUPDR |= 1UL;\n')), bare = await emulate(c(''));
  assert.deepEqual([pa0(pulled), pa0(bare)], [1, null], 'pulled up; with no pull-up, floating');
});

test('#10122 programmed as an STM32F4: OpenOCD\'s target, the bootloader\'s part; a drawing\'s outputs its LED first, PA0 and PB2 last', () => {
  assert.match(stm32OpenocdScript({ board: ID, image: '/x/bp.hex' }), /source \[find target\/stm32f4x\.cfg\]\nprogram \{\/x\/bp\.hex\} verify reset exit/);
  assert.deepEqual([BOOT_PARTS.stm32f411ce.pid, BOOT_PARTS.stm32f411ce.sectors.reduce((a, k) => a + k, 0)], [0x431, 512]);
  const one = (name) => ({ name, width: 1 });
  assert.deepEqual(assignStm32Pins([one('a')], [one('q')], {}, ID), { pins: { a: ['PA1'], q: ['PC13'] }, errors: [], warnings: [] });
});

// (DS10314's table 8, its UFQFPN48 column: some of its pins by number; the schematic's U1 has the same)
const UFQFPN48 = { 1: 'VBAT', 2: 'PC13', 5: 'PH0', 7: 'NRST', 9: 'VDDA', 10: 'PA0', 17: 'PA7', 20: 'PB2', 21: 'PB10', 22: 'VCAP1', 25: 'PB12', 33: 'PA12', 38: 'PA15', 44: 'BOOT0', 48: 'VDD' };
test('#10122 Show inside: its STM32F411CE, its pins the data sheet\'s, each header\'s pin one wire, its own parts\'', () => {
  const w = mcuWiring(PART);
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'STM32F411CE', package: 'UFQFPN48' }, 48]);
  for (const [n, name] of Object.entries(UFQFPN48)) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  for (const p of mcuBoard(ID).pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, p);
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`), ['PC13 C13', 'PH0 Y2 IN', 'PH1 Y2 OUT', 'NRST NRST button', 'PA0 KEY', 'PA11 USB D-', 'PA12 USB D+', 'PA13 SWD DIO', 'PA14 SWD SCK', 'BOOT0 BOOT0 button']);
  assert.equal(MCU_CHIP[ID].form, 'qfp');
});
