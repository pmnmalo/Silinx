// The Cortex-M emulator's peripherals told lazily (#7099; packages/silinx-cortexm/src/cpu.js's lag): the tickers given
// the cycles run at once when their next event is due, or before a device's register is read or written, rather than
// after each instruction. The same programs run told after each instruction (the old way, cpu.advance as it was) and
// lazily: the same pin changes, USART bytes and log at the same times (to a femtosecond: 72 MHz's 13888.9 ps per cycle
// summed in other steps), the same cycles and instructions; on the Nucleo at 16 MHz (SysTick's interrupt, a busy wait on
// its count, TIM3's PWM, USART2's bytes), on the Blue Pill at 72 MHz from its PLL (TIM2's PWM, USART1's), and on the
// RP2350 at 150 MHz (TIMER0's alarm interrupt, SIO's pin, UART0's frames; a busy wait on its timers' raw counts, read with
// no block told, #11873). The tickers told far fewer times than there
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

// the SDK's busy_wait_until: TIMERAWH and TIMERAWL read over and over; the counts read summed (each value matters), TIMER0
// from just before its low word's end, its alarm's interrupt on the way; TIMER1 counting clk_sys, then paused; a narrow
// read and an alias's
const WAITS = `${RP2350_H}
volatile uint32_t fired, sum, held, paused, narrow, alias, after;
void irq0_h(void) { REG(TIMER0 + 0x3c) = 1; fired++; REG(TIMER0 + 0x10) = REG(TIMER0 + 0x28) + 70; }
static void wait_until(uint32_t hi, uint32_t lo) {
  uint32_t h, l;
  while ((h = REG(TIMER0 + 0x24)) < hi) sum = sum * 31 + h;
  while (REG(TIMER0 + 0x24) == hi && (l = REG(TIMER0 + 0x28)) < lo) sum = sum * 31 + l;
}
int main(void) {
  clocks_init();
  held = REG(TIMER1 + 0x28);           /* (still in its reset: 0, said) */
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_TIMER1);
  REG(IO + 8 * 25 + 4) = 5;
  REG(PADS + 4 + 4 * 25) = 0x16;
  REG(SIO + 0x38) = 1u << 25;
  REG(TIMER0 + 0x04) = 0xfffffe0cu; REG(TIMER0) = 6;   /* 500 us before the low word's end */
  REG(TIMER1 + 0x38) = 1;
  REG(TIMER0 + 0x40) = 1;
  REG(NVIC_ISER0) = 1;
  REG(TIMER0 + 0x10) = REG(TIMER0 + 0x28) + 70;
  wait_until(6, 0xffffff00u);
  REG(SIO + 0x28) = 1u << 25;
  wait_until(7, 3);
  for (uint32_t t = 100;; t += 100) {
    REG(SIO + 0x28) = 1u << 25;
    wait_until(7, t);
    sum = sum * 31 + REG(TIMER1 + 0x28);
    narrow = *(volatile uint16_t *)(TIMER0 + 0x28);
    alias = REG(TIMER0 + 0x2028);
    if (t == 1000) { REG(TIMER1 + 0x30) = 1; paused = REG(TIMER1 + 0x28); }
    after = REG(TIMER1 + 0x28);
  }
}`;

test('#11873 the RP2350: a busy wait on TIMERAWL tells its blocks only at their events, every count read the same as told after each instruction', async () => {
  const elf = await build({ c: WAITS }), at = (soc, name) => soc.cpu.bus.read(soc.sym(name), 4);
  const parts = [boot(elf), eager(boot(elf))], [quick, old] = parts.map((soc) => record(soc, 3));
  same(quick, old, 'RP2350');
  assert.equal(Buffer.compare(Buffer.from(parts[0].sram.bytes), Buffer.from(parts[1].sram.bytes)), 0, 'the memory, the counts\' sum in it');
  const [soc] = parts;
  assert.ok(at(soc, 'sum') && at(soc, 'fired') >= 30, `${at(soc, 'fired')} alarms`);
  assert.deepEqual([at(soc, 'held'), at(soc, 'after')], [0, at(soc, 'paused')], 'TIMER1 0 in its reset, still while paused');
  assert.equal(at(soc, 'narrow'), at(soc, 'alias') & 0xffff);
  assert.equal(quick.log.length, 1);
  assert.match(quick.log[0], /^TIMER1 read while it is held in reset/);
  // GP25 at the low word's end less 256 µs, 3 µs past it, then every 100 µs (each to the loop's microsecond)
  const us = quick.changes.filter(([p]) => p === 'GP25').map(([, , t]) => t / 1e6), gaps = us.slice(-15).map((t, i, a) => (i ? Math.round(t - a[i - 1]) : 100));
  assert.ok(gaps.every((g) => Math.abs(g - 100) <= 1), gaps.join());
  // (at every read before, two in three of the loop's instructions)
  assert.ok(quick.ticks * 20 < quick.instructions, `told ${quick.ticks} times for ${quick.instructions} instructions`);
});

test('#7099 the Nucleo\'s 16 MHz program runs near real time (loosely: a fifth of it at least)', async () => {
  const soc = await runC('stm32f401re', NUCLEO);
  soc.runTo(5e9);   // (warmed up)
  // (the best of up to ten tenths of a second, the first over the bar ending it: a shared runner's pause slowed one
  // window to 16 % on Windows, where the program runs at about a third of real time, #7699, and three in a row to 17 %, #8187)
  let rate = 0;
  for (let k = 0; k < 10 && rate <= 0.2; k++) {
    const t0 = performance.now();
    soc.runTo(5e9 + (k + 1) * 100e9);
    rate = Math.max(rate, 0.1 / ((performance.now() - t0) / 1000));
  }
  console.log(`# the Nucleo at 16 MHz: ${(100 * rate).toFixed(0)} % of real time`);
  assert.ok(rate > 0.2, `${(100 * rate).toFixed(0)} % of real time`);
});
