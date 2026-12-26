// The Nucleo-F446RE (#10122; ST's MB1136, UM1724, its STM32F446RE: DS10693 and RM0390), over the Nucleo-F401RE's: its
// description, its circuit part and its Show inside the F401RE's with its own chip; its emulated part: 180 MHz with the
// over-drive (the exact messages without it, with the regulator's scale too low, with too few wait states), the PLL's R output, its interrupts,
// its UARTs and timers the F401 has not on their pins, USART6 not on PA11, what is not modelled said; its header (its RCC's
// registers where RM0390 has them), its starter built and run with no warning, its programming.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClang, clangRun, runC } from './stm32-lib.mjs';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { nodeStm32 } from '../core/bench-plan.js';
import { stm32Starter } from '../core/processor-board.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { systemPlan } from '../core/bench-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { STM32_PARTS } from '../core/stm32-parts.js';
import { stm32F4Header } from '../core/stm32-header-f4.js';
import { stm32LinkerScript } from '../core/stm32-compile.js';
import { stm32OpenocdScript } from '../core/stm32-openocd.js';
import { BOOT_PARTS } from '../core/stm32-uart-boot.js';
import { mcuWiring } from '../core/board-chip-mcu.js';
import { createStm32, PART_PINS } from '../packages/silinx-cortexm/src/index.js';

const MS = 1e9;   // (ps)
const ID = 'nucleo-f446re', PART = 'stm32f446re';
const partOf = (id) => BOARD_PARTS.find((p) => p.type === id);
const node = { id: 'nf', kind: 'mcu', board: ID, firmware: 'nf/build/nf.hex', interfaces: [] };
const sys = normalizeSystem({ name: 's', nodes: [node], links: [] });
const said = (soc) => soc.cpu.log.map((l) => l.message);

test('#10122 its description and its part: the Nucleo-F401RE\'s but its chip, its name and its prefix; Show inside too', () => {
  // (its memories, its node's name and its examples' suffix its own too, #11096)
  const plain = (b) => JSON.stringify(b, (k, v) => (['id', 'name', 'chip', 'mcu', 'clockHz', 'memory', 'nodeId', 'examples'].includes(k) ? undefined : v));
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.chip, b.mcu, b.clockHz], ['Nucleo-F446RE', PART, 'STM32F446RE', 180e6]);
  assert.equal(plain(b), plain(mcuBoard('nucleo-f401re')));
  const p = partOf(ID), q = partOf('nucleo-f401re');
  assert.deepEqual([p.prefix, p.pins, p.size], ['NF', q.pins, q.size]);
  assert.deepEqual(PART_PINS[PART], PART_PINS.stm32f401re.filter((x) => x !== 'PB11'), 'its LQFP64\'s port pins');
  const w = mcuWiring(p), v = mcuWiring(q);
  assert.deepEqual([w.chip, w.pins, w.wires], [{ device: 'STM32F446RE', package: 'LQFP64' }, v.pins, v.wires]);
});

// to `mhz` from the 8 MHz bypassed (VCO's input 2 MHz, `div` PLLP or, with `r`, PLLR), its wait states, its over-drive
const RUN_AT = ({ mhz, ws, od = false, vos = 3, r = 0, body = '__BKPT();' }) => `#include "stm32.h"
int main(void) {
  RCC->CR |= RCC_CR_HSEBYP | RCC_CR_HSEON;
  while (!(RCC->CR & RCC_CR_HSERDY)) { }
  RCC->APB1ENR |= RCC_APB1ENR_PWREN;
  PWR->CR = (PWR->CR & ~PWR_CR_VOS) | (${vos}UL << 14);
  RCC->PLLCFGR = 4 | (${r ? mhz * r / 2 : mhz}UL << 6) | RCC_PLLCFGR_PLLSRC | (8UL << 24) | (${r || 2}UL << 28);
  RCC->CR |= RCC_CR_PLLON;
${od ? '  PWR->CR |= PWR_CR_ODEN;\n  while (!(PWR->CSR & PWR_CSR_ODRDY)) { }\n  PWR->CR |= PWR_CR_ODSWEN;\n  while (!(PWR->CSR & PWR_CSR_ODSWRDY)) { }\n' : ''}  FLASH->ACR = ${ws}UL | FLASH_ACR_PRFTEN | FLASH_ACR_ICEN | FLASH_ACR_DCEN;
  RCC->CFGR = RCC_CFGR_PPRE1_DIV4 | RCC_CFGR_PPRE2_DIV2;
  while (!(RCC->CR & RCC_CR_PLLRDY)) { }
  RCC->CFGR |= ${r ? 'RCC_CFGR_SW_PLLR' : 'RCC_CFGR_SW_PLL'};
  while ((RCC->CFGR & RCC_CFGR_SWS) != ${r ? 'RCC_CFGR_SWS_PLLR' : 'RCC_CFGR_SWS_PLL'}) { }
  ${body}
  return 0;
}
`;
const HSE = { hse: { hz: 8e6, bypassOnly: true } };
const at = async (o) => { const soc = await runC(PART, RUN_AT(o), HSE); soc.runTo(5e9); assert.equal(soc.cpu.halted?.reason, 'breakpoint'); return soc; };

test('#10122 the STM32F446 at 180 MHz with its over-drive, 5 wait states: no message; without the over-drive, with a lower scale, with 4: said', async () => {
  const soc = await at({ mhz: 180, ws: 5, od: true });
  assert.deepEqual(soc.rcc.clocks, { sysclk: 180e6, hclk: 180e6, pclk1: 45e6, pclk2: 90e6, tim1: 90e6, tim2: 180e6 });
  assert.deepEqual(said(soc), []);
  assert.deepEqual(said(await at({ mhz: 180, ws: 5 })), ['HCLK at 180 MHz without the over-drive (PWR->CR\'s ODEN, then ODSWEN): past the 168 MHz it gives (RM0390)']);
  assert.deepEqual(said(await at({ mhz: 168, ws: 5 })), []);
  assert.deepEqual(said(await at({ mhz: 168, ws: 5, vos: 2 })), ['HCLK at 168 MHz with the regulator\'s scale 2 (PWR->CR\'s VOS): past the 144 MHz it gives (RM0390)']);
  assert.deepEqual(said(await at({ mhz: 168, ws: 5, vos: 2, od: true })), []);
  assert.deepEqual(said(await at({ mhz: 180, ws: 4, od: true })), ['HCLK at 180 MHz needs 5 flash wait states (FLASH->ACR\'s LATENCY), it has 4: the part would fetch wrong instructions']);
  // (its table 5: one more wait state each 30 MHz)
  assert.deepEqual([said(await at({ mhz: 90, ws: 2 })), said(await at({ mhz: 120, ws: 3 })), said(await at({ mhz: 150, ws: 4 }))], [[], [], []]);
});

test('#10122 its system clock from the PLL\'s R output (SW 11), which the F401 has not', async () => {
  const soc = await at({ mhz: 100, ws: 3, r: 4 });
  assert.deepEqual([soc.rcc.source, soc.rcc.clocks.sysclk, said(soc)], ['PLL_R', 100e6, []]);
});

test('#10122 the STM32F411\'s regulator: 100 MHz needs scale 1, its reset\'s is 2', async () => {
  const c = (vos) => `#include "stm32.h"\nint main(void) {\n  RCC->APB1ENR |= RCC_APB1ENR_PWREN;\n${vos}  FLASH->ACR = 3;\n  RCC->PLLCFGR = 16 | (200UL << 6) | (4UL << 24);\n  RCC->CFGR = RCC_CFGR_PPRE1_DIV2;\n`
    + '  RCC->CR |= RCC_CR_PLLON;\n  while (!(RCC->CR & RCC_CR_PLLRDY)) { }\n  RCC->CFGR |= RCC_CFGR_SW_PLL;\n  __BKPT();\n  return 0;\n}\n';
  const run = async (vos) => { const soc = await runC('stm32f411ce', c(vos), {}); soc.runTo(5e9); return said(soc); };
  assert.deepEqual(await run(''), ['HCLK at 100 MHz with the regulator\'s scale 2 (PWR->CR\'s VOS): past the 84 MHz it gives (RM0383)']);
  assert.deepEqual(await run('  PWR->CR |= 3UL << 14;\n'), []);
});

// a pin's edges once a program's UART sent 'U' (0x55: ten edges, start bit to stop bit)
const UART = (u, en, port, pin, afn) => `#include "stm32.h"
int main(void) {
  RCC->AHB1ENR |= 15;
  RCC->APB1ENR |= ${en};
  ${port}->AFR[${pin >> 3}] |= ${afn}UL << ${4 * (pin & 7)};
  ${port}->MODER = (${port}->MODER & ~(3UL << ${2 * pin})) | (2UL << ${2 * pin});
  ${u}->BRR = 139;
  ${u}->CR1 = USART_CR1_UE | USART_CR1_TE;
  NVIC_EnableIRQ(${u}_IRQn);
  (void) ${u}->SR;                 /* read, then DR written: TC, 1 at reset, cleared */
  ${u}->DR = 0x55;
  ${u}->CR1 |= USART_CR1_TCIE;
  for (;;) { }
}
void ${u}_IRQHandler(void) { ${u}->SR &= ~USART_SR_TC; GPIOB->MODER |= 1; GPIOB->BSRR = 1; __BKPT(); }
`;
test('#10122 its UARTs the F401 has not, each on its data sheet\'s pins, its interrupt its own', async () => {
  for (const [u, en, port, pin, afn] of [['USART3', 'RCC_APB1ENR_USART3EN', 'GPIOB', 10, 7], ['USART3', 'RCC_APB1ENR_USART3EN', 'GPIOC', 10, 7],
    ['UART4', 'RCC_APB1ENR_UART4EN', 'GPIOA', 0, 8], ['UART4', 'RCC_APB1ENR_UART4EN', 'GPIOC', 10, 8], ['UART5', 'RCC_APB1ENR_UART5EN', 'GPIOC', 12, 8]]) {
    const soc = await runC(PART, UART(u, en, port, pin, afn), HSE), name = `P${port[4]}${pin}`;
    soc.runTo(20e9);
    assert.equal(soc.cpu.halted?.reason, 'breakpoint', `${u}'s interrupt`);
    const edges = soc.changes.filter(([p, v]) => p === name && v != null).map(([, , t]) => t).slice(-10);
    assert.equal(edges.length, 10, `${u} on ${name}`);
    // (115200 baud: 139 cycles of the 16 MHz a bit; the times in us)
    assert.ok(edges.slice(1).every((t, i) => Math.abs(t - edges[i] - 139 / 16) < 0.1), `${u} on ${name}: its bits' times`);
    assert.deepEqual(said(soc), [], u);
  }
  const af = createStm32(PART).map.af;
  assert.deepEqual([af.PA11[8], af.PA12[8], af.PC6[8], createStm32('stm32f401re').map.af.PA11[8]], [undefined, undefined, ['USART6', 'TX'], ['USART6', 'TX']]);
});

// a PWM of 25% at 1 kHz on a timer's channel 1
const PWM = (tim, bus, bit, pin, afn, moe) => `#include "stm32.h"
int main(void) {
  RCC->AHB1ENR |= 7;
  RCC->${bus} |= 1UL << ${bit};
  GPIO${pin[1]}->AFR[${Number(pin.slice(2)) >> 3}] |= ${afn}UL << ${4 * (Number(pin.slice(2)) & 7)};
  GPIO${pin[1]}->MODER |= 2UL << ${2 * Number(pin.slice(2))};
  ${tim}->PSC = 15;
  ${tim}->ARR = 999;
  ${tim}->CCR1 = 250;
  ${tim}->CCMR1 = TIM_CCMR1_OC1M_PWM1;
  ${tim}->CCER = TIM_CCER_CC1E;
${moe ? `  ${tim}->BDTR = TIM_BDTR_MOE;\n` : ''}  ${tim}->CR1 = TIM_CR1_CEN;
  for (;;) { }
}
`;
test('#10122 its timers the F401 has not: TIM8 (its MOE needed), TIM12, TIM13 and TIM14, a PWM each on its pin', async () => {
  const on = async (tim, bus, bit, pin, afn, moe = false) => {
    const soc = await runC(PART, PWM(tim, bus, bit, pin, afn, moe), HSE);
    soc.runTo(5e9);
    assert.deepEqual(said(soc), [], tim);
    const e = soc.changes.filter(([p, v, t]) => p === pin && v != null && t > 1500).map(([, v, t]) => [v, t]), up = e.findIndex(([v]) => v === 1);
    return e.length < 3 ? null : [Math.round(e[up + 1][1] - e[up][1]), Math.round(e[up + 2][1] - e[up][1])];   // (us high, us a period)
  };
  assert.deepEqual(await on('TIM8', 'APB2ENR', 1, 'PC6', 3, true), [250, 1000]);
  assert.equal(await on('TIM8', 'APB2ENR', 1, 'PC6', 3), null, 'no MOE: no output');
  assert.deepEqual(await on('TIM12', 'APB1ENR', 6, 'PB14', 9), [250, 1000]);
  assert.deepEqual(await on('TIM13', 'APB1ENR', 7, 'PA6', 9), [250, 1000]);
  assert.deepEqual(await on('TIM14', 'APB1ENR', 8, 'PA7', 9), [250, 1000]);
});

test('#10122 what is not modelled said, once each; its identity', async () => {
  const soc = await runC(PART, '#include "stm32.h"\nint main(void) {\n  RCC->APB2ENR |= RCC_APB2ENR_ADC2EN;\n  ADC2->CR2 = 1;\n  ADC2->CR2 = 1;\n  TIM6->ARR = 9;\n  *(volatile unsigned *) 0x40007400UL = 1;\n  __BKPT();\n  return 0;\n}\n', HSE);
  soc.runTo(5e9);
  assert.deepEqual(said(soc), ['ADC2 is not modelled yet: its registers read 0 and ignore writes (at 0x40012108)', 'TIM6 is not modelled yet: its registers read 0 and ignore writes (at 0x4000102C)', 'DAC is not modelled yet: its registers read 0 and ignore writes (at 0x40007400)']);
  assert.deepEqual([soc.bus.read(0xe0042000, 4) & 0xfff, soc.bus.read(0x1fff7a22, 2), soc.part.sram], [0x421, 512, 128 * 1024]);
});

test('#10122 its header: its RCC\'s registers at RM0390\'s offsets, its vectors; its linker script', async () => {
  const h = stm32F4Header(PART);
  for (const l of ['#define STM32F446xx', '  UART4_IRQn = 52,', '  TIM8_CC_IRQn = 46,', '  FMPI2C1_ER_IRQn = 96', '#define UART5  ((USART_TypeDef *) UART5_BASE)']) assert.ok(h.includes(l), l);
  const { irqs } = STM32_PARTS[PART];
  assert.deepEqual([irqs.length, irqs[39], irqs[81], irqs[84], irqs[91]], [97, 'USART3', 'FPU', 'SPI4', 'SAI2']);
  const offs = { AHB3RSTR: 0x18, APB1RSTR: 0x20, AHB1ENR: 0x30, AHB3ENR: 0x38, APB1ENR: 0x40, AHB3LPENR: 0x58, APB1LPENR: 0x60, BDCR: 0x70, SSCGR: 0x80, PLLI2SCFGR: 0x84, PLLSAICFGR: 0x88, DCKCFGR: 0x8c, CKGATENR: 0x90, DCKCFGR2: 0x94 };
  const c = `#include "stm32.h"\n#include <stddef.h>\n${Object.entries(offs).map(([r, o]) => `_Static_assert(offsetof(RCC_TypeDef, ${r}) == ${o}, "${r}");`).join('\n')}\nint main(void) { for (;;) { } }\n`;
  const r = await buildClang(PART, { 'p/main.c': c }, { dir: 'p', name: 'p' });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  assert.match(stm32LinkerScript(PART), /LENGTH = 512K\n.*LENGTH = 128K/);
});

/** `c` built for the board (no error, no warning) and emulated on its bench: { sim, boards }. */
async function emulate(c) {
  const prog = nodeStm32(node, ['nf/main.c']), r = await buildStm32Node(node, prog, async () => c, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { nf: { name: node.firmware, data: r.hex } } }, boards = emulationBoards(sys, inputs);
  const { sim } = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(sim, boards);
  return { sim, boards, lines: r.lines };
}

test('#10122 its starter and B1: built with no warning, LD2 blinking on PA5; a program that copies B1 to LD2', async () => {
  const { sim, boards } = await emulate(stm32Starter(ID));
  const led = (e, t) => { e.sim.run(t - 10 * MS); boardStates(e.sim, e.boards, 0, t - 10 * MS); e.sim.run(t); return Math.round(boardStates(e.sim, e.boards, t - 10 * MS, t).nf.led); };
  assert.deepEqual([led({ sim, boards }, 300 * MS), led({ sim, boards }, 800 * MS)].sort(), [0, 1]);
  const e = await emulate('#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= 1UL << 10;\n  for (;;) GPIOA->BSRR = (GPIOC->IDR & (1UL << 13)) ? 1UL << 21 : 1UL << 5;\n}\n');
  assert.equal(led(e, 20 * MS), 0, 'B1 released');
  setBoardInput(e.sim, e.boards[0], 'PC13', 1);
  assert.equal(led(e, 40 * MS), 1, 'B1 pressed');
});

test('#10122 a wire on its PA2 or PA3 warned of as the Nucleo-F401RE\'s (#9774); programmed as an STM32F4', () => {
  assert.deepEqual(partOf(ID).pins.filter((p) => p.unbridged).map((p) => [p.name, p.unbridged]), [['PA2', 'CN10'], ['PA3', 'CN10']]);
  assert.match(stm32OpenocdScript({ board: ID, image: '/x/nf.hex' }), /source \[find target\/stm32f4x\.cfg\]\nprogram \{\/x\/nf\.hex\} verify reset exit/);
  assert.deepEqual([BOOT_PARTS[PART].pid, BOOT_PARTS[PART].sectors.reduce((a, k) => a + k, 0)], [0x421, 512]);
});
