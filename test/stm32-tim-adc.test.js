// The STM32's timers and ADC in the Cortex-M emulator (#6647, phase 3; packages/silinx-cortexm/src/stm32-tim.js,
// stm32-adc.js): register-level C (Silinx's headers, built by @silinx/clang-arm) checked against RM0008's and RM0368's
// rules: a PWM's period and duty measured on its pin ((PSC + 1)(ARR + 1) timer clocks, CCR of them high in PWM mode 1,
// inverted by CCxP), the timer's clock twice PCLK1 when APB1 divides (the Blue Pill at 72 MHz), the update interrupt's
// rate counting up and down, toggle on match, one-pulse mode, ARR's preload, TIM1's outputs only with MOE, input capture
// of a square wave put on the pin; the ADC's values (a voltage against 3.3 V, the F4's 10-bit resolution, the
// temperature sensor at 25 °C), its conversion time (sampling + 12.5 ADC clocks), a scanned sequence with its EOC
// interrupt, an ADC clock past 14 MHz said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC } from './stm32-lib.mjs';

/** A pin's high and low stretches (µs) from its changes after `from` µs: [[high, low], …]. */
function pulses(changes, pin, from = 0) {
  const e = changes.filter(([p, , t]) => p === pin && t >= from).map(([, v, t]) => [v, t]);
  const out = [];
  for (let i = 0; i + 2 < e.length; i++) if (e[i][0] === 1 && e[i + 1][0] === 0) out.push([e[i + 1][1] - e[i][1], e[i + 2][1] - e[i + 1][1]]);
  return out;
}
const near = (a, b, eps = 0.05) => Math.abs(a - b) <= eps;

const PWM_F4 = (ccer = 'TIM_CCER_CC1E') => `#include "stm32.h"
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB1ENR |= RCC_APB1ENR_TIM2EN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_1;   /* PA5 (LD2): AF1, TIM2_CH1 */
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~(0xFUL << 20)) | (1UL << 20);
  TIM2->PSC = 15;          /* 16 MHz / 16: 1 MHz */
  TIM2->ARR = 999;         /* 1 kHz */
  TIM2->CCR1 = 250;        /* 25 % */
  TIM2->CCMR1 = TIM_CCMR1_OC1M_PWM1 | TIM_CCMR1_OC1PE;
  TIM2->CCER = ${ccer};
  TIM2->EGR = TIM_EGR_UG;
  TIM2->CR1 = TIM_CR1_ARPE | TIM_CR1_CEN;
  for (;;) __WFI();
}
`;

test('#6647 PWM: the Nucleo\'s LD2 (PA5, TIM2_CH1 by AF1) at 1 kHz and 25 %; CC1P inverts it', async () => {
  const soc = await runC('stm32f401re', PWM_F4());
  soc.runTo(5.5e9);
  const p = pulses(soc.changes, 'PA5', 100);
  assert.ok(p.length >= 4);
  for (const [high, low] of p) assert.ok(near(high, 250) && near(low, 750), `${high} ${low}`);
  const inv = await runC('stm32f401re', PWM_F4('TIM_CCER_CC1E | TIM_CCER_CC1P'));
  inv.runTo(5.5e9);
  for (const [high, low] of pulses(inv.changes, 'PA5', 100)) assert.ok(near(high, 750) && near(low, 250), `${high} ${low}`);
  assert.deepEqual([...soc.cpu.log, ...inv.cpu.log], []);
});

const F1_72 = `  RCC->CR |= RCC_CR_HSEON;
  while (!(RCC->CR & RCC_CR_HSERDY)) { }
  FLASH->ACR = FLASH_ACR_PRFTBE | FLASH_ACR_LATENCY_2;
  RCC->CFGR |= RCC_CFGR_PPRE1_DIV2 | RCC_CFGR_ADCPRE_DIV6 | RCC_CFGR_PLLSRC | RCC_CFGR_PLLMULL9;
  RCC->CR |= RCC_CR_PLLON;
  while (!(RCC->CR & RCC_CR_PLLRDY)) { }
  RCC->CFGR |= RCC_CFGR_SW_PLL;
  while ((RCC->CFGR & RCC_CFGR_SWS) != RCC_CFGR_SWS_PLL) { }`;

const UPDATES = (dir) => `#include "stm32.h"
volatile uint32_t updates;
void TIM2_IRQHandler(void) { if (TIM2->SR & TIM_SR_UIF) { TIM2->SR = ~TIM_SR_UIF; updates++; } }
int main(void) {
${F1_72}
  RCC->APB1ENR |= RCC_APB1ENR_TIM2EN;
  TIM2->PSC = 7199;        /* TIM2's clock: 36 MHz × 2 = 72 MHz; / 7200: 10 kHz */
  TIM2->ARR = 99;          /* 100 Hz */
  TIM2->DIER = TIM_DIER_UIE;
  TIM2->EGR = TIM_EGR_UG;
  TIM2->SR = 0;
  TIM2->CR1 = TIM_CR1_CEN ${dir};
  NVIC_EnableIRQ(TIM2_IRQn);
  for (;;) __WFI();
}
`;

test('#6647 the update interrupt at 100 Hz on the Blue Pill at 72 MHz: TIM2\'s clock twice PCLK1 (36 MHz), counting up and down', async () => {
  for (const dir of ['', '| TIM_CR1_DIR']) {
    const soc = await runC('stm32f103c8', UPDATES(dir), { hse: { hz: 8e6 } });
    soc.runTo(105e9);
    // (counting down from the 0 that UG left while counting up: an underflow at the first count, then every 10 ms)
    assert.equal(soc.word('updates'), dir ? 11 : 10, dir || 'up');
    assert.deepEqual(soc.cpu.log, []);
  }
});

const TOGGLE_OPM = `#include "stm32.h"
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPBEN | RCC_APB2ENR_IOPAEN | RCC_APB2ENR_TIM1EN;
  RCC->APB1ENR |= RCC_APB1ENR_TIM4EN | RCC_APB1ENR_TIM3EN;
  GPIOB->CRL = (GPIOB->CRL & ~(0xFUL << 24)) | (0xAUL << 24);   /* PB6: TIM4_CH1, AF push-pull */
  GPIOA->CRL = (GPIOA->CRL & ~(0xFUL << 28)) | (0xAUL << 28);   /* PA7: TIM3_CH2 */
  GPIOA->CRH = (GPIOA->CRH & ~0xFUL) | 0xAUL;                   /* PA8: TIM1_CH1 */
  TIM4->PSC = 7; TIM4->ARR = 999; TIM4->CCR1 = 500;             /* 1 MHz; toggled every 1000 µs */
  TIM4->CCMR1 = 3UL << 4;
  TIM4->CCER = TIM_CCER_CC1E;
  TIM4->CR1 = TIM_CR1_CEN;
  TIM3->PSC = 7; TIM3->ARR = 299; TIM3->CCR2 = 100;             /* one 200 µs pulse after 100 µs */
  TIM3->CCMR1 = 7UL << 12;                                      /* PWM mode 2 */
  TIM3->CCER = TIM_CCER_CC2E;
  TIM3->EGR = TIM_EGR_UG;
  TIM3->CR1 = TIM_CR1_OPM | TIM_CR1_CEN;
  TIM1->PSC = 7; TIM1->ARR = 99; TIM1->CCR1 = 50;
  TIM1->CCMR1 = TIM_CCMR1_OC1M_PWM1;
  TIM1->CCER = TIM_CCER_CC1E;
  TIM1->CR1 = TIM_CR1_CEN;
  for (volatile int i = 0; i < 2000; i++) { }
  TIM1->BDTR = TIM_BDTR_MOE;
  for (;;) __WFI();
}
`;

test('#6647 toggle on match (TIM4_CH1, PB6), one-pulse mode (TIM3_CH2, PA7, PWM mode 2), TIM1\'s output only once BDTR.MOE', async () => {
  const soc = await runC('stm32f103c8', TOGGLE_OPM);
  soc.runTo(6e9);
  const pb6 = soc.changes.filter(([p, v]) => p === 'PB6' && v !== null).map(([, , t]) => t);
  // (no UG: PSC is loaded at the first update, the counter at 8 MHz until then; every 1000 µs from the third edge)
  assert.ok(near(pb6[1] - pb6[0], 500 / 8 + 0.1, 0.5) && near(pb6[2] - pb6[1], 500 / 8 + 500), `${pb6.slice(0, 3)}`);
  pb6.slice(3).forEach((t, i) => assert.ok(near(t - pb6[i + 2], 1000), `${t - pb6[i + 2]}`));
  const pa7 = soc.changes.filter(([p]) => p === 'PA7').map(([, v]) => v);
  assert.deepEqual(pa7, [0, 1, 0], 'one pulse, then stopped');
  const pa7t = soc.changes.filter(([p]) => p === 'PA7').map(([, , t]) => t);
  assert.ok(near(pa7t[2] - pa7t[1], 200), `${pa7t}`);
  assert.equal(soc.byName.get('TIM3').cr1 & 1, 0, 'CEN cleared by the update');
  const pa8 = soc.changes.filter(([p]) => p === 'PA8');
  assert.notEqual(pa8[0][1], null, 'driven only from MOE on');
  assert.ok(pa8[0][2] > 1000 / 8, 'after the loop');
  for (const [high, low] of pulses(soc.changes, 'PA8')) assert.ok(near(high, 50) && near(low, 50));
});

test('#6647 input capture: TIM3_CH1 (PA6) timing the rising edges of a square wave put on the pin; ARR\'s preload until the update', async () => {
  const soc = await runC('stm32f103c8', `#include "stm32.h"
volatile uint32_t periods[4], n;
static uint32_t last;
void TIM3_IRQHandler(void) {
  if (TIM3->SR & TIM_SR_CC1IF) { uint32_t c = TIM3->CCR1; if (n < 4) periods[n++] = (c - last) & 0xFFFF; last = c; }
}
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN;
  RCC->APB1ENR |= RCC_APB1ENR_TIM3EN;
  TIM3->PSC = 7;              /* 1 MHz */
  TIM3->CCMR1 = 1;            /* CC1S 01: IC1 on TI1 */
  TIM3->CCER = TIM_CCER_CC1E; /* rising edges */
  TIM3->DIER = TIM_DIER_CC1IE;
  TIM3->EGR = TIM_EGR_UG;     /* (PSC loaded) */
  TIM3->CR1 = TIM_CR1_CEN;
  NVIC_EnableIRQ(TIM3_IRQn);
  for (;;) __WFI();
}
`);
  soc.setInput('PA6', 0);
  soc.runTo(5e7);
  for (let i = 0; i < 6; i++) {
    soc.setInput('PA6', 1); soc.runTo(soc.time + 100e6);
    soc.setInput('PA6', 0); soc.runTo(soc.time + 200e6);
  }
  const periods = [0, 1, 2, 3].map((i) => soc.bus.read(soc.sym('periods') + 4 * i, 4));
  periods.slice(1).forEach((p) => assert.ok(Math.abs(p - 300) <= 1, `${periods}`));
  // ARR preloaded with ARPE: the old one until the update
  const tim = soc.byName.get('TIM3');
  tim.write(0x00, 0x81);
  tim.write(0x2c, 10);
  assert.equal(tim.active.arr, 0xffff);
  tim.write(0x14, 1);
  assert.equal(tim.active.arr, 10);
});

const ADC_F1 = (clock = '') => `#include "stm32.h"
__attribute__((used, retain)) volatile uint32_t v[4], took;
static uint32_t convert(uint32_t ch) {
  ADC1->SQR3 = ch;
  uint32_t t0 = DWT->CYCCNT;
  ADC1->CR2 |= ADC_CR2_ADON;               /* (ADON again: a conversion) */
  while (!(ADC1->SR & ADC_SR_EOC)) { }
  took = DWT->CYCCNT - t0;
  return ADC1->DR;
}
int main(void) {
${clock}
  CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;
  DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_ADC1EN;
  GPIOA->CRL &= ~0xFFUL;                    /* PA0, PA1: analog */
  ADC1->SMPR2 = 7 | (7 << 3);               /* 239.5 cycles */
  ADC1->SMPR1 = (7UL << 18) | (7UL << 21);  /* IN16, IN17 */
  ADC1->CR2 = ADC_CR2_ADON | ADC_CR2_TSVREFE;
  ADC1->CR2 |= ADC_CR2_CAL;
  while (ADC1->CR2 & ADC_CR2_CAL) { }
  v[0] = convert(0); v[1] = convert(1); v[2] = convert(16); v[3] = convert(17);
  __BKPT();
  return 0;
}
`;

test('#6647 the Blue Pill\'s ADC: PA0 at 1.65 V, PA1 at 3.3 V, the temperature sensor and VREFINT; 252 ADC clocks a conversion; its clock past 14 MHz said', async () => {
  const soc = await runC('stm32f103c8', ADC_F1().replace('ADC_CR2_TSVREFE', '(1UL << 23)'));
  soc.setAnalog('PA0', 1.65);
  soc.setAnalog('PA1', 3.3);
  soc.runTo(5e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  const v = [0, 1, 2, 3].map((i) => soc.bus.read(soc.sym('v') + 4 * i, 4));
  assert.deepEqual(v, [2048, 4095, Math.round((1.43 / 3.3) * 4095), Math.round((1.2 / 3.3) * 4095)]);
  // (239.5 + 12.5) ADC clocks of PCLK2 / 2 = 4 MHz: 504 core cycles, the polling's few cycles added
  const took = soc.word('took');
  assert.ok(took >= 504 && took < 520, `${took}`);
  assert.deepEqual(soc.cpu.log, []);
  const fast = await runC('stm32f103c8', ADC_F1(F1_72.replace('| RCC_CFGR_ADCPRE_DIV6 ', '')).replace('ADC_CR2_TSVREFE', '(1UL << 23)'), { hse: { hz: 8e6 } });
  fast.runTo(5e9);
  assert.deepEqual(fast.cpu.log.map((l) => l.message), ['ADC1\'s clock at 36 MHz, past its 14 MHz (RCC->CFGR\'s ADCPRE)']);
});

test('#6647 the Nucleo\'s ADC: SWSTART, 10-bit resolution, a scanned sequence of two channels with its EOC interrupt, continuous', async () => {
  const soc = await runC('stm32f401re', `#include "stm32.h"
volatile uint32_t got[8], n;
void ADC_IRQHandler(void) { uint32_t d = ADC1->DR; if (n < 8) got[n++] = d; }
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB2ENR |= RCC_APB2ENR_ADC1EN;
  GPIOA->MODER |= 3UL | (3UL << 8);         /* PA0, PA4: analog */
  ADC1->CR1 = (1UL << 24) | (1UL << 8) | (1UL << 5);   /* RES 10 bits, SCAN, EOCIE */
  ADC1->SQR1 = 1UL << 20;                   /* 2 conversions */
  ADC1->SQR3 = 0 | (4 << 5);                /* IN0, IN4 */
  ADC1->CR2 = ADC_CR2_ADON | ADC_CR2_CONT | ADC_CR2_EOCS;
  NVIC_EnableIRQ(ADC_IRQn);
  ADC1->CR2 |= ADC_CR2_SWSTART;
  for (;;) __WFI();
}
`);
  soc.setAnalog('PA0', 1.65);
  soc.setAnalog('PA4', 0.825);
  soc.runTo(1e9);
  const got = [0, 1, 2, 3].map((i) => soc.bus.read(soc.sym('got') + 4 * i, 4));
  assert.deepEqual(got, [512, 256, 512, 256]);
  assert.deepEqual(soc.cpu.log, []);
});

test('#9293 regression: a scanned sequence\'s EOC and interrupt at its end only (the F4 with EOCS 0, the F1), after each conversion with EOCS 1', async () => {
  const program = (f4, cr2) => `#include "stm32.h"
volatile uint32_t got[8], n;
void ${f4 ? 'ADC_IRQHandler' : 'ADC1_2_IRQHandler'}(void) { uint32_t d = ADC1->DR; if (n < 8) got[n] = d; n++; }
int main(void) {
  ${f4 ? 'RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN; GPIOA->MODER |= 0x3FUL;' : 'RCC->APB2ENR |= RCC_APB2ENR_IOPAEN; GPIOA->CRL &= ~0xFFFUL;'}   /* PA0-PA2: analog */
  RCC->APB2ENR |= RCC_APB2ENR_ADC1EN;
  ADC1->CR1 = (1UL << 8) | (1UL << 5);              /* SCAN, EOCIE */
  ADC1->SQR1 = 2UL << 20;                           /* 3 conversions: IN0, IN1, IN2 */
  ADC1->SQR3 = 0 | (1 << 5) | (2 << 10);
  NVIC_EnableIRQ(${f4 ? 'ADC_IRQn' : 'ADC1_2_IRQn'});
  ADC1->CR2 = ADC_CR2_ADON ${cr2};
  ${f4 ? 'ADC1->CR2 |= ADC_CR2_SWSTART;' : 'ADC1->CR2 |= ADC_CR2_ADON;'}
  for (;;) __WFI();
}
`;
  for (const [part, cr2, want] of [['stm32f401re', '', [2048]], ['stm32f401re', '| ADC_CR2_EOCS', [1024, 512, 2048]], ['stm32f103c8', '', [2048]]]) {
    const soc = await runC(part, program(part === 'stm32f401re', cr2));
    soc.setAnalog('PA0', 0.8252); soc.setAnalog('PA1', 0.4126); soc.setAnalog('PA2', 1.65);
    soc.runTo(1e9);
    const n = soc.word('n');
    assert.deepEqual(Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym('got') + 4 * i, 4)), want, `${part} ${cr2}`);
    assert.deepEqual(soc.cpu.log, []);
  }
});

// a part with TIM2 (32 bits on the F4) and TIM3 (16) clocked, their registers written from here, at 1 MHz (PSC 15 of 16 MHz)
const IDLE_TIM = `#include "stm32.h"
int main(void) { RCC->APB1ENR |= RCC_APB1ENR_TIM2EN | RCC_APB1ENR_TIM3EN; for (;;) __WFI(); }
`;
const TIM2 = 0x40000000, TIM3 = 0x40000400;
const T = { CR1: 0, SR: 0x10, EGR: 0x14, CNT: 0x24, PSC: 0x28, ARR: 0x2c };
async function idleTimer(base, arr, cr1 = 0) {
  const soc = await runC('stm32f401re', IDLE_TIM);
  soc.runTo(1e8);
  const reg = (r) => soc.bus.read(base + T[r], 4);
  const set = (r, v) => soc.bus.write(base + T[r], 4, v);
  const us = (n) => soc.runTo(soc.time + n * 1e6);
  set('PSC', 15); set('ARR', arr); set('EGR', 1); set('SR', 0); set('CR1', 1 | cr1);
  return { soc, reg, set, us };
}

test('#9293 regression: ARR lowered below the count (ARPE 0): the counter goes on to its maximum, wraps to 0 with no update event, then overflows at ARR', async () => {
  const { soc, reg, set, us } = await idleTimer(TIM3, 50000);
  us(1000.5);
  assert.equal(reg('CNT'), 1000);
  set('ARR', 500);
  us(10);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [1010, 0], 'it counts on');
  us(65535 - 1010);
  assert.equal(reg('CNT'), 65535);
  us(1);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [0, 0], 'wrapped, no update event');
  us(500);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [500, 0]);
  us(1);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [0, 1], 'the overflow at ARR');
  // with ARPE the new ARR waits for the update event: no count past it
  const p = await idleTimer(TIM3, 2000, 0x80);
  p.us(1000.5);
  p.set('ARR', 500);
  p.us(1000);
  assert.deepEqual([p.reg('CNT'), p.reg('SR') & 1], [2000, 0]);
  p.us(1);
  assert.deepEqual([p.reg('CNT'), p.reg('SR') & 1], [0, 1]);
  p.us(501);
  assert.equal(p.reg('CNT'), 0, 'the next period ARR + 1 = 501');
  // centre-aligned (CMS 01), counting up: the same, up to the maximum
  const c = await idleTimer(TIM3, 50000, 0x20);
  c.us(1000.5);
  c.set('ARR', 500);
  c.us(10);
  assert.deepEqual([c.reg('CNT'), c.reg('SR') & 1], [1010, 0]);
  c.set('ARR', 1010);
  c.us(10);
  assert.deepEqual([c.reg('CNT'), c.reg('SR') & 1], [1000, 0], 'ARR written the count: it turns, no event');
  assert.deepEqual([...soc.cpu.log, ...p.soc.cpu.log, ...c.soc.cpu.log], []);
});

test('#9293 regression: a 32-bit timer\'s ARR and CNT past 0x7FFFFFFF; a null ARR blocks the counter', async () => {
  const { soc, reg, set, us } = await idleTimer(TIM2, 0xffffffff);
  us(100.5);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [100, 0]);
  set('CNT', 0xfffffff0);
  us(15);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [0xffffffff, 0]);
  us(1);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [0, 1], 'the overflow at ARR, the maximum');
  set('SR', 0);
  us(20);
  set('ARR', 0);
  us(50);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [20, 0], 'blocked');
  set('ARR', 30);
  us(10);
  assert.deepEqual([reg('CNT'), reg('SR') & 1], [30, 0], 'counting again');
  assert.deepEqual(soc.cpu.log, []);
});
