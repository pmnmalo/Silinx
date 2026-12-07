// The Cortex-M emulator's peripherals told lazily (#7099; packages/silinx-cortexm/src/cpu.js's lag): the tickers given
// the cycles run at once when their next event is due, or before a device's register is read or written, rather than
// after each instruction. The same programs run told after each instruction (the old way, cpu.advance as it was) and
// lazily: the same pin changes, USART bytes and log at the same times (to a femtosecond: 72 MHz's 13888.9 ps per cycle
// summed in other steps), the same cycles and instructions; on the Nucleo at 16 MHz (SysTick's interrupt, a busy wait on
// its count, TIM3's PWM, USART2's bytes), on the Blue Pill at 72 MHz from its PLL (TIM2's PWM, USART1's), and on the
// RP2350 at 150 MHz (TIMER0's alarm interrupt, SIO's pin, UART0's frames). The tickers told far fewer times than there
// are instructions; the speed checked loosely (a slow machine's: the measure printed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC } from './stm32-lib.mjs';
import { build, boot, RP2350_H } from './rp2350-lib.mjs';

const LOOP = (port, usart, led) => `
volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }
static void delay(uint32_t n) { uint32_t s = ms; while (ms - s < n) { } }
static void blink(void) {
  for (;;) {
    ${port}->ODR ^= 1 << ${led};
    for (const char *s = "tick\\r\\n"; *s; s++) { while (!(${usart}->SR & USART_SR_TXE)) { } ${usart}->DR = *s; }
    delay(10);
  }
}`;

const NUCLEO = `#include "stm32.h"
${LOOP('GPIOA', 'USART2', 5)}
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB1ENR |= RCC_APB1ENR_USART2EN | RCC_APB1ENR_TIM3EN;
  GPIOA->MODER = (GPIOA->MODER & ~(GPIO_MODER_MODER5 | GPIO_MODER_MODER2 | GPIO_MODER_MODER6)) | GPIO_MODER_MODER5_0 | GPIO_MODER_MODER2_1 | GPIO_MODER_MODER6_1;
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~((0xFUL << 8) | (0xFUL << 24))) | (7UL << 8) | (2UL << 24);   /* PA2: USART2_TX; PA6: TIM3_CH1 */
  USART2->BRR = 16000000 / 115200;
  USART2->CR1 = USART_CR1_UE | USART_CR1_TE;
  TIM3->PSC = 15; TIM3->ARR = 99; TIM3->CCR1 = 30;
  TIM3->CCMR1 = TIM_CCMR1_OC1M_PWM1 | TIM_CCMR1_OC1PE; TIM3->CCER = TIM_CCER_CC1E; TIM3->EGR = TIM_EGR_UG; TIM3->CR1 = TIM_CR1_CEN;
  SysTick_Config(16000);
  blink();
  return 0;
}
`;

const BLUE_PILL = `#include "stm32.h"
${LOOP('GPIOC', 'USART1', 13)}
int main(void) {
  RCC->CR |= RCC_CR_HSEON;
  while (!(RCC->CR & RCC_CR_HSERDY)) { }
  FLASH->ACR = FLASH_ACR_PRFTBE | FLASH_ACR_LATENCY_2;
  RCC->CFGR |= RCC_CFGR_PPRE1_DIV2 | RCC_CFGR_PLLSRC | RCC_CFGR_PLLMULL9;
  RCC->CR |= RCC_CR_PLLON;
  while (!(RCC->CR & RCC_CR_PLLRDY)) { }
  RCC->CFGR |= RCC_CFGR_SW_PLL;
  while ((RCC->CFGR & RCC_CFGR_SWS) != RCC_CFGR_SWS_PLL) { }
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_IOPCEN | RCC_APB2ENR_USART1EN;
  RCC->APB1ENR |= RCC_APB1ENR_TIM2EN;
  GPIOC->CRH = (GPIOC->CRH & ~(0xFUL << 20)) | (0x2UL << 20);   /* PC13: an output */
  GPIOA->CRL = (GPIOA->CRL & ~0xFUL) | 0xAUL;                    /* PA0: TIM2_CH1 */
  GPIOA->CRH = (GPIOA->CRH & ~(0xFUL << 4)) | (0xAUL << 4);      /* PA9: USART1_TX */
  USART1->BRR = 72000000 / 115200;
  USART1->CR1 = USART_CR1_UE | USART_CR1_TE;
  TIM2->PSC = 71; TIM2->ARR = 99; TIM2->CCR1 = 30;
  TIM2->CCMR1 = TIM_CCMR1_OC1M_PWM1 | TIM_CCMR1_OC1PE; TIM2->CCER = TIM_CCER_CC1E; TIM2->EGR = TIM_EGR_UG; TIM2->CR1 = TIM_CR1_CEN;
  SysTick_Config(72000);
  blink();
  return 0;
}
`;

const PICO = `${RP2350_H}
volatile uint32_t fired;
void irq0_h(void) { REG(TIMER0 + 0x3c) = 1; REG(SIO + 0x28) = 1u << 25; fired++; REG(TIMER0 + 0x10) = REG(TIMER0 + 0x28) + 250; }
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_UART0);
  REG(IO + 8 * 25 + 4) = 5;
  REG(PADS + 4 + 4 * 25) = 0x16;
  REG(SIO + 0x38) = 1u << 25;
  pin_function(0, 2, 0x16);
  REG(UART0 + 0x24) = 81;
  REG(UART0 + 0x28) = 24;
  REG(UART0 + 0x2c) = 0x70;
  REG(UART0 + 0x30) = 0x301;
  REG(TIMER0 + 0x40) = 1;
  REG(NVIC_ISER0) = 1;
  REG(TIMER0 + 0x10) = REG(TIMER0 + 0x28) + 250;
  for (;;) {
    for (const char *s = "tick\\n"; *s; s++) { while (REG(UART0 + 0x18) & 0x20) {} REG(UART0) = (uint8_t)*s; }
    uint32_t f = fired;
    while (fired - f < 3) { }            /* (a busy wait on the SRAM, as the STM32's) */
  }
}`;

/** The part told after each instruction, as before #7099. */
function eager(soc) {
  soc.cpu.advance = function advance(cycles) { this.cycles += cycles; this.lag += cycles; this.sync(); };
  return soc;
}

/** The part run to `ms` in 1 ms slices: its pins' changes, its log, cycles, instructions, the tickers' calls, the time. */
function record(soc, ms) {
  const changes = [];
  soc.onChange((pin, value, t) => changes.push([pin, value, t]));
  let ticks = 0;
  const tick = soc.tick.bind(soc);
  soc.tick = (c) => { ticks++; tick(c); };
  const t0 = performance.now();
  for (let k = 1; k <= ms; k++) soc.runTo(k * 1e9);
  const wall = (performance.now() - t0) / 1000;
  const { cycles, instructions, log } = soc.cpu;
  return { changes, cycles, instructions, ticks, log: log.map((m) => m.message), time: soc.time, rate: soc.time / 1e12 / wall };
}

/** Two runs' events the same, their times to a femtosecond. */
function same(lazy, old, what) {
  assert.equal(lazy.cycles, old.cycles, `${what}: cycles`);
  assert.equal(lazy.instructions, old.instructions, `${what}: instructions`);
  assert.deepEqual(lazy.log, old.log, `${what}: log`);
  assert.equal(lazy.changes.length, old.changes.length, `${what}: pin changes`);
  lazy.changes.forEach(([pin, value, t], i) => {
    const [p, v, u] = old.changes[i];
    assert.ok(pin === p && value === v && Math.abs(t - u) < 0.01, `${what}: change ${i}: ${pin} ${value} at ${t} ps, was ${p} ${v} at ${u} ps`);
  });
  assert.ok(Math.abs(lazy.time - old.time) < 0.01, `${what}: time`);
}

const STM32 = [
  ['the Nucleo-F401RE at 16 MHz', 'stm32f401re', NUCLEO, {}, ['PA2', 'PA5', 'PA6']],
  ['the Blue Pill at 72 MHz', 'stm32f103c8', BLUE_PILL, { hse: { hz: 8e6 } }, ['PA0', 'PA9', 'PC13']],
];

for (const [what, part, c, options, pins] of STM32) {
  test(`#7099 ${what}: the peripherals told lazily, the same run as told after each instruction`, async () => {
    const lazy = record(await runC(part, c, options), 30);
    const old = record(eager(await runC(part, c, options)), 30);
    same(lazy, old, what);
    assert.deepEqual([...new Set(lazy.changes.map(([p]) => p))].sort(), pins, 'the LED, the PWM, the USART\'s TX');
    assert.deepEqual(lazy.log, []);
    assert.ok(lazy.ticks * 20 < lazy.instructions, `told ${lazy.ticks} times for ${lazy.instructions} instructions`);
    assert.ok(old.ticks >= old.instructions);
  });
}

test('#7099 the RP2350 at 150 MHz: the blocks told lazily, the same run as told after each instruction', async () => {
  const elf = await build({ c: PICO });
  const lazy = record(boot(elf), 5);
  const old = record(eager(boot(elf)), 5);
  same(lazy, old, 'RP2350');
  assert.equal(lazy.changes.filter(([p]) => p === 'GP25').length, 20, 'GP25 toggled every 250 µs');
  assert.ok(lazy.changes.some(([p]) => p === 'GP0'), 'UART0\'s frames');
  assert.deepEqual(lazy.log, []);
  assert.ok(lazy.ticks * 20 < lazy.instructions, `told ${lazy.ticks} times for ${lazy.instructions} instructions`);
});

// (#7699: by the process's own CPU time, the best of three 0.1 s: a loaded runner's wall clock, another process's time in it,
// measured 16 % on Windows where the emulator runs at 160 %)
const cpuSeconds = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1e6; };
test('#7099 the Nucleo\'s 16 MHz program runs near real time (loosely: a fifth of it at least)', async () => {
  const soc = await runC('stm32f401re', NUCLEO);
  soc.runTo(5e9);   // (warmed up)
  let rate = 0;
  for (let k = 0; k < 3; k++) {
    const t0 = cpuSeconds(), at = soc.time;
    soc.runTo(at + 100e9);
    rate = Math.max(rate, (soc.time - at) / 1e12 / Math.max(cpuSeconds() - t0, 1e-3));
  }
  console.log(`# the Nucleo at 16 MHz: ${(100 * rate).toFixed(0)} % of real time`);
  assert.ok(rate > 0.2, `${(100 * rate).toFixed(0)} % of real time`);
});
