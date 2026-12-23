// An STM32's system reset in the Cortex-M emulator (#10223; packages/silinx-cortexm/src/stm32.js, stm32-rcc.js, cpu.js):
// a program that resets itself (NVIC_SystemReset) finds its peripherals, its clocks and its pins as at a reset, and what a
// system reset keeps: RCC_CSR's reset flags, with the software reset's and the pin's, and the Backup domain's RCC_BDCR
// (RM0008 7.1.1, 7.3.9, 7.3.10; RM0368 6.1.1, 6.3.17, 6.3.18), PWR_CSR's BRE (RM0368 5.4.2), DBGMCU_CR (RM0368 23.16.3)
// and the SRAM; AIRCR's VECTRESET, the core's alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC } from './stm32-lib.mjs';

// each part: its registers a program finds after the reset (address, reset value), and its set-up before it
const PARTS = {
  stm32f103c8: {
    hse: { hz: 8e6 }, led: 'PC13', rcc: 0x40021000, bdcr: 0x20, csr: 0x24, power: 0x0c000000, hclk: 8e6,
    setup: `RCC->APB2ENR = RCC_APB2ENR_IOPCEN | RCC_APB2ENR_USART1EN; RCC->APB1ENR = RCC_APB1ENR_TIM2EN;
  GPIOC->CRH = 0x44244444; GPIOC->BSRR = 1UL << 13;
  FLASH->ACR = 0x12; RCC->CFGR = RCC_CFGR_PPRE1_DIV2;`,
    // CR (HSIRDY and HSION, HSITRIM), CFGR, APB2ENR, APB1ENR, AHBENR, FLASH->ACR; with their clocks on: GPIOC's CRH and ODR
    found: { 0x40021000: 0x83, 0x40021004: 0, 0x40021018: 0, 0x4002101c: 0, 0x40021014: 0x14, 0x40022000: 0x30 },
    port: { on: [0x40021018, 0x10], regs: { 0x40011004: 0x44444444, 0x4001100c: 0 } },
    timer: { on: [0x4002101c, 1], regs: { 0x40000000: 0, 0x4000000c: 0, 0x4000002c: 0xffff } },
  },
  stm32f401re: {
    hse: { hz: 8e6, bypassOnly: true }, led: 'PA5', rcc: 0x40023800, bdcr: 0x70, csr: 0x74, power: 0x0e000000, hclk: 16e6,
    setup: `RCC->AHB1ENR = RCC_AHB1ENR_GPIOAEN; RCC->APB1ENR = RCC_APB1ENR_TIM2EN | RCC_APB1ENR_PWREN; PWR->CR = 0xC100; PWR->CSR = 0x300;
  GPIOA->MODER = 0xA8000400; GPIOA->BSRR = 1UL << 5;
  FLASH->ACR = 2; RCC->CFGR = RCC_CFGR_PPRE1_DIV2;`,
    found: { 0x40023800: 0x83, 0x40023808: 0, 0x40023830: 0, 0x40023840: 0, 0x40023844: 0, 0x40023c00: 0 },
    port: { on: [0x40023830, 1], regs: { 0x40020000: 0xa8000000, 0x40020014: 0 } },
    timer: { on: [0x40023840, 1], regs: { 0x40000000: 0, 0x4000000c: 0, 0x4000002c: 0xffffffff } },
  },
};

// the first run sets the part up and resets it; the second stops at once, before it touches a register. KEPT: an SRAM word
// that the start-up code leaves as it is
const program = (setup, reset = 'NVIC_SystemReset();') => `#include "stm32.h"
#define KEPT (*(volatile uint32_t *) 0x20003000)
void TIM2_IRQHandler(void) { TIM2->SR = 0; }
int main(void) {
  if (KEPT == 0x600D) { __BKPT(); for (;;) { } }
  KEPT = 0x600D;
  ${setup}
  RCC->BDCR = 0x8101;
  RCC->CSR = 1;
  *(volatile uint32_t *) 0xE0042004 = 7;
  TIM2->ARR = 99; TIM2->DIER = 1; TIM2->CR1 = 1;
  NVIC_EnableIRQ(TIM2_IRQn);
  for (volatile int i = 0; i < 200; i++) { }
  ${reset}
  return 0;
}
`;

for (const [part, p] of Object.entries(PARTS)) {
  test(`#10223 the ${part}'s own reset: its peripherals, clocks and pins as at a reset; the reset flags, the Backup domain, DBGMCU_CR and the SRAM kept`, async () => {
    const soc = await runC(part, program(p.setup), { hse: p.hse });
    const at = (a) => soc.bus.read(Number(a), 4);
    assert.equal(at(p.rcc + p.csr), p.power, 'the power-on\'s flags');
    soc.runTo(5e9);
    assert.equal(soc.cpu.halted?.reason, 'breakpoint');
    for (const [a, v] of Object.entries(p.found)) assert.equal(at(a), v, `0x${Number(a).toString(16)}`);
    assert.equal(soc.rcc.clocks.hclk, p.hclk);
    assert.equal(soc.rcc.clocks.pclk1, p.hclk);
    // its LED's pin driven to 1, then floating
    assert.deepEqual(soc.changes.filter(([pin]) => pin === p.led).map(([, v]) => v).slice(-2), [1, null]);
    // (its flags kept, the software reset's and the pin's set; LSION cleared)
    assert.equal(at(p.rcc + p.csr), (p.power | 0x14000000) >>> 0);
    assert.equal(at(p.rcc + p.bdcr), 0x8101);
    assert.equal(at(0xe0042004), 7);
    for (const { on: [a, v], regs } of [p.port, p.timer]) {
      soc.bus.write(a, 4, v);
      for (const [r, x] of Object.entries(regs)) assert.equal(at(r), x, `0x${Number(r).toString(16)}`);
    }
    assert.equal(at(0xe000e100), 0, 'the NVIC\'s enables');
    assert.deepEqual(soc.cpu.log, []);
    // RMVF: the flags cleared
    soc.bus.write(p.rcc + p.csr, 4, 1 << 24);
    assert.equal(at(p.rcc + p.csr), 0);
  });

  test(`#10223 the ${part}'s VECTRESET: the core's alone, its peripherals and flags as they were`, async () => {
    const soc = await runC(part, program(p.setup, 'SCB->AIRCR = 0x05FA0001; for (;;) { }'), { hse: p.hse });
    soc.runTo(5e9);
    assert.equal(soc.cpu.halted?.reason, 'breakpoint');
    assert.equal(soc.pinLevel(p.led), 1);
    assert.equal(soc.bus.read(p.rcc + p.csr, 4), p.power + 1);
    assert.equal(soc.rcc.clocks.pclk1, p.hclk / 2);
    assert.deepEqual(soc.cpu.log, []);
  });
}

test('#10223 PWR_CSR on the STM32F401: BRE, the Backup domain\'s, kept; EWUP cleared; PWR_CR back to its reset', async () => {
  const soc = await runC('stm32f401re', program(PARTS.stm32f401re.setup));
  soc.runTo(5e9);
  soc.bus.write(0x40023840, 4, 1 << 28);
  assert.deepEqual([soc.bus.read(0x40007000, 4), soc.bus.read(0x40007004, 4)], [0x8000, (1 << 14) | (1 << 9)]);
});

test('#10223 the power-on\'s reset, a program\'s load: its flags and BDCR at their reset values', async () => {
  const soc = await runC('stm32f401re', program(PARTS.stm32f401re.setup));
  soc.runTo(5e9);
  soc.resetPeripherals();
  assert.deepEqual([soc.bus.read(0x40023874, 4), soc.bus.read(0x40023870, 4)], [0x0e000000, 0]);
});
