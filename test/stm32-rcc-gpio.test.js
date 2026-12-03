// The STM32's clocks, GPIO and external interrupts in the Cortex-M emulator (#6647, phase 3;
// packages/silinx-cortexm/src/stm32-rcc.js, stm32-gpio.js, stm32-exti.js, stm32.js): programs written as a course's
// register-level C (Silinx's headers, built by @silinx/clang-arm) run on each part, checked against the reference
// manuals' rules: the PLL's clocks (the F1's HSE × 9 to 72 MHz, the F4's HSE bypassed through PLLM, PLLN, PLLP to
// 84 MHz) and SysTick's milliseconds at them, the flash's wait states, a peripheral with its clock off, the F1's and the
// F4's pin modes (push-pull, open drain, pull-up and pull-down, floating), BSRR's set winning over its reset, the F1's
// JTAG pins until SWJ_CFG frees them, a short circuit, EXTI's edges (the F1's PA0 rising, the Nucleo's PC13 falling).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC, callIn } from './stm32-lib.mjs';

const F1_72MHZ = `#include "stm32.h"
volatile uint32_t ms, done;
void SysTick_Handler(void) { ms++; }
int main(void) {
  RCC->CR |= RCC_CR_HSEON;
  while (!(RCC->CR & RCC_CR_HSERDY)) { }
  FLASH->ACR = FLASH_ACR_PRFTBE | LATENCY;
  RCC->CFGR |= RCC_CFGR_PPRE1_DIV2 | RCC_CFGR_PLLSRC | RCC_CFGR_PLLMULL9;
  RCC->CR |= RCC_CR_PLLON;
  while (!(RCC->CR & RCC_CR_PLLRDY)) { }
  RCC->CFGR |= RCC_CFGR_SW_PLL;
  while ((RCC->CFGR & RCC_CFGR_SWS) != RCC_CFGR_SWS_PLL) { }
  SystemCoreClock = 72000000;
  SysTick_Config(SystemCoreClock / 1000);
  while (ms < 3) __WFI();
  done = 1;
  __BKPT();
  return 0;
}
`;

test('#6647 the Blue Pill at 72 MHz: HSE × 9 by the PLL, APB1 / 2, 2 wait states; SysTick\'s milliseconds at HCLK; too few wait states said', async () => {
  const soc = await runC('stm32f103c8', F1_72MHZ.replace('LATENCY', 'FLASH_ACR_LATENCY_2'), { hse: { hz: 8e6 } });
  soc.runTo(10e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual(soc.rcc.clocks, { sysclk: 72e6, hclk: 72e6, pclk1: 36e6, pclk2: 72e6, tim1: 72e6, tim2: 72e6, adc: 36e6 });
  assert.equal(soc.rcc.source, 'PLL');
  assert.equal(soc.bus.read(0x40021004, 4) & 0xc, 8, 'CFGR\'s SWS: the PLL');
  // three milliseconds of SysTick, after the few microseconds of the start on HSI
  assert.ok(soc.time > 3e9 && soc.time < 3.02e9, `${soc.time} ps`);
  assert.deepEqual(soc.cpu.log, []);
  const slow = await runC('stm32f103c8', F1_72MHZ.replace('LATENCY', '0'), { hse: { hz: 8e6 } });
  slow.runTo(10e9);
  assert.deepEqual(slow.cpu.log.map((l) => l.message), ['HCLK at 72 MHz needs 2 flash wait states (FLASH->ACR\'s LATENCY), it has 0: the part would fetch wrong instructions']);
});

const F4_84MHZ = `#include "stm32.h"
volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }
int main(void) {
  RCC->CR |= BYPASS RCC_CR_HSEON;
  while (!(RCC->CR & RCC_CR_HSERDY)) { }
  RCC->APB1ENR |= RCC_APB1ENR_PWREN;
  PWR->CR |= 2UL << 14;
  FLASH->ACR = FLASH_ACR_LATENCY_2WS | FLASH_ACR_PRFTEN | FLASH_ACR_ICEN | FLASH_ACR_DCEN;
  RCC->PLLCFGR = 8 | (336 << 6) | (1 << 16) | RCC_PLLCFGR_PLLSRC | (7 << 24);
  RCC->CFGR = RCC_CFGR_PPRE1_DIV2;
  RCC->CR |= RCC_CR_PLLON;
  while (!(RCC->CR & RCC_CR_PLLRDY)) { }
  RCC->CFGR |= RCC_CFGR_SW_PLL;
  while ((RCC->CFGR & RCC_CFGR_SWS) != RCC_CFGR_SWS_PLL) { }
  SystemCoreClock = 84000000;
  SysTick_Config(SystemCoreClock / 1000);
  while (ms < 2) __WFI();
  __BKPT();
  return 0;
}
`;

test('#6647 the Nucleo-F401RE at 84 MHz: the ST-Link\'s 8 MHz through HSEBYP, PLLM 8, PLLN 336, PLLP 4; without HSEBYP HSE never starts, said', async () => {
  const nucleo = { hse: { hz: 8e6, bypassOnly: true } };
  const soc = await runC('stm32f401re', F4_84MHZ.replace('BYPASS', 'RCC_CR_HSEBYP |'), nucleo);
  soc.runTo(5e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  assert.deepEqual(soc.rcc.clocks, { sysclk: 84e6, hclk: 84e6, pclk1: 42e6, pclk2: 84e6, tim1: 84e6, tim2: 84e6 });
  assert.ok(soc.time > 2e9 && soc.time < 2.01e9);
  assert.equal(soc.bus.read(0x40007004, 4), 1 << 14, 'PWR->CSR\'s VOSRDY');
  assert.deepEqual(soc.cpu.log, []);
  const stuck = await runC('stm32f401re', F4_84MHZ.replace('BYPASS', ''), nucleo);
  stuck.runTo(1e9);
  assert.equal(stuck.cpu.halted, null);
  assert.equal(stuck.rcc.source, 'HSI');
  assert.deepEqual(stuck.cpu.log.map((l) => l.message), ['HSE turned on without HSEBYP: the board has no crystal (its 8 MHz comes from outside), so HSERDY never rises']);
});

const F1_PINS = `#include "stm32.h"
__attribute__((used, retain)) void halt(void) { __BKPT(); }
__attribute__((used, retain)) void forgot(void) { GPIOC->CRH = 0x00200000; GPIOC->BSRR = 1 << 13; }
__attribute__((used, retain)) void init(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_IOPBEN | RCC_APB2ENR_IOPCEN | RCC_APB2ENR_AFIOEN;
  GPIOA->CRL = (GPIOA->CRL & ~0xFFFUL) | (8 << 0) | (8 << 4) | (4 << 8);   /* PA0, PA1: pulled; PA2 floating */
  GPIOA->ODR = 1;                                                         /* PA0 up, PA1 down */
  GPIOB->CRH = (GPIOB->CRH & ~(0xFUL << 16)) | (6UL << 16);               /* PB12: open drain */
  GPIOC->CRH = (GPIOC->CRH & ~(GPIO_CRH_MODE13 | GPIO_CRH_CNF13)) | GPIO_CRH_MODE13_1;
}
__attribute__((used, retain)) uint32_t idr(GPIO_TypeDef *p) { return p->IDR; }
__attribute__((used, retain)) void bsrr(GPIO_TypeDef *p, uint32_t v) { p->BSRR = v; }
__attribute__((used, retain)) void brr(GPIO_TypeDef *p, uint32_t v) { p->BRR = v; }
__attribute__((used, retain)) void pb3(void) { GPIOB->CRL = (GPIOB->CRL & ~(0xFUL << 12)) | (2UL << 12); GPIOB->BSRR = 1 << 3; }
__attribute__((used, retain)) void jtag_off(void) { AFIO->MAPR = AFIO_MAPR_SWJ_CFG_JTAGDISABLE; }
int main(void) { for (;;) { } }
`;
const GPIOA = 0x40010800, GPIOB = 0x40010c00, GPIOC = 0x40011000;

test('#6647 the F1\'s pins: pull-up, pull-down, floating, open drain, push-pull; BSRR\'s set winning, BRR; a port with its clock off; the JTAG pins; a short circuit', async () => {
  const soc = await runC('stm32f103c8', F1_PINS);
  callIn(soc, 'forgot');
  assert.equal(soc.bus.read(GPIOC + 4, 4), 0, 'GPIOC with its clock off reads 0');
  assert.deepEqual(soc.cpu.log.map((l) => l.message), ['GPIOC written while its clock is off (RCC->APB2ENR\'s IOPCEN): the write is lost'], 'said once');
  soc.cpu.log.length = 0;
  callIn(soc, 'init');
  assert.deepEqual(['PA0', 'PA1', 'PA2', 'PB12', 'PC13'].map((p) => soc.pinLevel(p)), [1, 0, null, 0, 0]);
  assert.equal(callIn(soc, 'idr', [GPIOA]).r[0] & 7, 0b001);
  soc.setInput('PA0', 0);
  soc.setInput('PA2', 1);
  assert.equal(callIn(soc, 'idr', [GPIOA]).r[0] & 7, 0b100);
  soc.changes.length = 0;
  callIn(soc, 'bsrr', [GPIOC, 1 << 13]);
  callIn(soc, 'brr', [GPIOC, 1 << 13]);
  callIn(soc, 'bsrr', [GPIOC, (1 << 13) | (1 << 29)]);
  callIn(soc, 'bsrr', [GPIOB, 1 << 12]);
  assert.deepEqual(soc.changes.map(([p, v]) => [p, v]), [['PC13', 1], ['PC13', 0], ['PC13', 1], ['PB12', null]], 'set wins over reset; an open drain\'s 1 released');
  soc.setInput('PB12', 0);
  assert.equal(callIn(soc, 'idr', [GPIOB]).r[0] >>> 12 & 1, 0, 'the released open drain reads what drives it');
  soc.setInput('PC13', 0);
  assert.deepEqual(soc.cpu.log.map((l) => l.message), ['PC13 driven to 1 by the part and to 0 from outside: a short circuit on the board']);
  // PB3 is JTDO until SWJ_CFG frees it
  soc.changes.length = 0;
  callIn(soc, 'pb3');
  assert.deepEqual(soc.changes, []);
  assert.equal(soc.cpu.log.at(-1).message, 'PB3 is an output, but the debug port keeps it (AFIO->MAPR\'s SWJ_CFG): it drives nothing');
  callIn(soc, 'jtag_off');
  assert.deepEqual(soc.changes.map(([p, v]) => [p, v]), [['PB3', 1]]);
});

const F4_PINS = `#include "stm32.h"
__attribute__((used, retain)) void halt(void) { __BKPT(); }
__attribute__((used, retain)) void init(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOBEN | RCC_AHB1ENR_GPIOCEN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;           /* LD2 */
  GPIOB->MODER |= GPIO_MODER_MODER8_0;
  GPIOB->OTYPER |= GPIO_OTYPER_OT8;                                                   /* PB8 open drain */
  GPIOB->PUPDR |= GPIO_PUPDR_PUPD8_0 | GPIO_PUPDR_PUPD9_1;                            /* PB8 pull-up, PB9 pull-down */
  GPIOC->PUPDR |= GPIO_PUPDR_PUPD0_0;
}
__attribute__((used, retain)) uint32_t idr(GPIO_TypeDef *p) { return p->IDR; }
__attribute__((used, retain)) void bsrr(GPIO_TypeDef *p, uint32_t v) { p->BSRR = v; }
__attribute__((used, retain)) void analog(void) { GPIOC->MODER |= 3UL; }
int main(void) { for (;;) { } }
`;

test('#6647 the F4\'s pins: MODER, OTYPER, PUPDR, BSRR; an analog pin reads 0; the reset\'s debug pins PA13, PA14 and their pulls', async () => {
  const soc = await runC('stm32f401re', F4_PINS);
  assert.equal(soc.byName.get('GPIOA').r.MODER, 0xa8000000, 'GPIOA->MODER at the reset');
  callIn(soc, 'init');
  assert.deepEqual(['PA5', 'PB8', 'PB9', 'PA13', 'PA14', 'PC0'].map((p) => soc.pinLevel(p)), [0, 0, 0, 1, 0, 1]);
  callIn(soc, 'bsrr', [0x40020000, 1 << 5]);
  callIn(soc, 'bsrr', [0x40020400, 1 << 8]);
  assert.deepEqual(['PA5', 'PB8'].map((p) => soc.pinLevel(p)), [1, 1], 'PB8 released: its pull-up');
  assert.equal(callIn(soc, 'idr', [0x40020800]).r[0] & 1, 1);
  callIn(soc, 'analog');
  assert.equal(callIn(soc, 'idr', [0x40020800]).r[0] & 1, 0, 'an analog pin reads 0');
  assert.deepEqual(soc.cpu.log, []);
});

const EXTI_F4 = `#include "stm32.h"
volatile uint32_t presses;
void EXTI15_10_IRQHandler(void) { if (EXTI->PR & EXTI_PR_PR13) { EXTI->PR = EXTI_PR_PR13; presses++; } }
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOCEN;
  RCC->APB2ENR |= RCC_APB2ENR_SYSCFGEN;
  SYSCFG->EXTICR[3] = (SYSCFG->EXTICR[3] & ~(0xFUL << 4)) | (2UL << 4);   /* EXTI13: port C */
  EXTI->IMR |= EXTI_IMR_MR13;
  EXTI->FTSR |= EXTI_FTSR_TR13;
  NVIC_EnableIRQ(EXTI15_10_IRQn);
  for (;;) __WFI();
}
`;
const EXTI_F1 = `#include "stm32.h"
volatile uint32_t rises;
void EXTI0_IRQHandler(void) { EXTI->PR = EXTI_PR_PR0; rises++; }
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_AFIOEN;
  AFIO->EXTICR[0] &= ~0xFUL;            /* EXTI0: port A */
  EXTI->IMR |= EXTI_IMR_MR0;
  EXTI->RTSR |= EXTI_RTSR_TR0;
  NVIC_EnableIRQ(EXTI0_IRQn);
  for (;;) __WFI();
}
`;

test('#6647 EXTI: the Nucleo\'s B1 (PC13) falling, the Blue Pill\'s PA0 rising; their handlers once per edge, the pending bit cleared', async () => {
  const f4 = await runC('stm32f401re', EXTI_F4);
  f4.setInput('PC13', 1);
  f4.runTo(1e8);
  for (let i = 0; i < 3; i++) {
    f4.setInput('PC13', 0);
    f4.runTo(f4.time + 1e8);
    f4.setInput('PC13', 1);
    f4.runTo(f4.time + 1e8);
  }
  assert.equal(f4.word('presses'), 3);
  assert.equal(f4.exti.pr, 0);
  // another port's PA13 on line 13: not selected
  f4.setInput('PA13', 0);
  f4.runTo(f4.time + 1e8);
  assert.equal(f4.word('presses'), 3);
  const f1 = await runC('stm32f103c8', EXTI_F1);
  f1.setInput('PA0', 0);
  f1.runTo(1e8);
  for (let i = 0; i < 2; i++) { f1.setInput('PA0', 1); f1.runTo(f1.time + 1e8); f1.setInput('PA0', 0); f1.runTo(f1.time + 1e8); }
  assert.equal(f1.word('rises'), 2);
  assert.deepEqual([...f4.cpu.log, ...f1.cpu.log], []);
});
