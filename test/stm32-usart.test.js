// The STM32's USARTs in the Cortex-M emulator (#6647, phase 3; packages/silinx-cortexm/src/stm32-usart.js): programs in
// register-level C (Silinx's headers, built by @silinx/clang-arm) sending and receiving, checked against RM0008's and
// RM0368's frame: the characters' times from BRR (a bit BRR's PCLK cycles, the F4's OVER8 half of that), the TX pin's
// waveform decoded independently here back into its characters (start bit, 8 data bits LSB first, the stop bit), 9 bits
// with even parity, two stop bits; the receiver from a terminal (an echo with its RXNE interrupt) and from bits put on
// the RX pin at their times, a frame error when the stop bit is 0, an overrun; the TX pin released with TE off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runC } from './stm32-lib.mjs';

/** The TX pin's changes ([pin, value, t µs]) decoded as a UART's frames at `baud`: [[byte, start µs]]. */
function decode(changes, pin, baud, { bits = 8 } = {}) {
  const edges = changes.filter(([p]) => p === pin).map(([, v, t]) => [v, t]);
  const level = (t) => { let v = 1; for (const [x, at] of edges) { if (at <= t) v = x; else break; } return v; };
  const bit = 1e6 / baud, out = [];
  for (let i = 0; i < edges.length; i++) {
    const [v, t] = edges[i];
    if (v !== 0 || (out.length && t < out.at(-1)[2])) continue;
    let byte = 0;
    for (let k = 0; k < bits; k++) byte |= level(t + (k + 1.5) * bit) << k;
    if (level(t + (bits + 1.5) * bit) !== 1) continue;
    out.push([byte, t, t + (bits + 1) * bit]);
  }
  return out.map(([b, t]) => [b, t]);
}

const SEND = (usart, setup, text) => `#include "stm32.h"
static void put(char c) { while (!(${usart}->SR & USART_SR_TXE)) { } ${usart}->DR = (uint8_t) c; }
int main(void) {
${setup}
  for (const char *s = "${text}"; *s; s++) put(*s);
  while (!(${usart}->SR & USART_SR_TC)) { }
  __BKPT();
  return 0;
}
`;
const F1_USART1 = `  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_USART1EN;
  GPIOA->CRH = (GPIOA->CRH & ~(GPIO_CRH_MODE9 | GPIO_CRH_CNF9)) | GPIO_CRH_MODE9_1 | GPIO_CRH_CNF9_1;   /* PA9: TX, AF push-pull */
  USART1->BRR = 8000000 / 115200;
  USART1->CR1 = USART_CR1_UE | USART_CR1_TE;`;
const F4_USART2 = (cr1 = '', brr = '16000000 / 9600') => `  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB1ENR |= RCC_APB1ENR_USART2EN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER2) | GPIO_MODER_MODER2_1;   /* PA2: AF7, USART2's TX */
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~(0xFUL << 8)) | (7UL << 8);
  USART2->BRR = ${brr};
  USART2->CR1 = USART_CR1_UE | USART_CR1_TE ${cr1};`;

test('#6647 the Blue Pill\'s USART1 on PA9 at 115200 baud: the characters, their times (BRR 69 at 8 MHz), the pin\'s waveform decoded back', async () => {
  const soc = await runC('stm32f103c8', SEND('USART1', F1_USART1, 'Silinx\\r\\n'));
  soc.runTo(5e9);
  assert.equal(soc.cpu.halted?.reason, 'breakpoint');
  const sent = soc.sent.USART1;
  assert.equal(String.fromCharCode(...sent.map(([b]) => b)), 'Silinx\r\n');
  // one frame (10 bits of 69 cycles at 8 MHz: 86.25 µs) after the other
  const frame = (10 * 69) / 8;
  sent.slice(1).forEach(([, t], i) => assert.ok(Math.abs(t - sent[i][1] - frame) < 0.01, `${t - sent[i][1]}`));
  const wave = decode(soc.changes, 'PA9', 8e6 / 69);
  assert.deepEqual(wave.map(([b]) => b), sent.map(([b]) => b));
  wave.forEach(([, start], i) => assert.ok(Math.abs(sent[i][1] - start - frame) < 0.01, 'a character told at its frame\'s end'));
  assert.deepEqual(soc.cpu.log, []);
});

test('#6647 the Nucleo\'s USART2 on PA2 (AF7): 9600 baud at 16 MHz, OVER8\'s BRR; 9 bits with even parity; two stop bits', async () => {
  const plain = await runC('stm32f401re', SEND('USART2', F4_USART2(), 'OK'));
  plain.runTo(10e9);
  assert.deepEqual(decode(plain.changes, 'PA2', 16e6 / 1666).map(([b]) => b), [0x4f, 0x4b]);
  // OVER8: BRR's mantissa × 8 + its fraction's 3 bits; 16 MHz / 9600 / 8 = 208.33: 208, fraction 3 (0.375)
  const over8 = await runC('stm32f401re', SEND('USART2', F4_USART2('| USART_CR1_OVER8', '(208 << 4) | 3'), 'A'));
  over8.runTo(10e9);
  const [[, , t0], [, , t1]] = over8.changes.filter(([p]) => p === 'PA2').slice(1, 3);
  assert.ok(Math.abs((t1 - t0) - (208 * 8 + 3) / 16) < 0.001, `a bit of (208 × 8 + 3) cycles: ${t1 - t0} µs`);
  // M (9 bits) with PCE: 8 data bits and the parity bit; 'C' 0x43: three 1s, even parity 1
  const parity = await runC('stm32f401re', SEND('USART2', F4_USART2('| USART_CR1_M | USART_CR1_PCE'), 'C'));
  parity.runTo(10e9);
  assert.deepEqual(decode(parity.changes, 'PA2', 16e6 / 1666, { bits: 9 }).map(([b]) => b), [0x143]);
  const stops = await runC('stm32f401re', SEND('USART2', `${F4_USART2()}\n  USART2->CR2 = 2UL << 12;`, 'UU'));
  stops.runTo(10e9);
  const [a, b] = stops.sent.USART2;
  assert.ok(Math.abs(b[1] - a[1] - (11 * 1666) / 16) < 0.01, 'two stop bits: 11 bits a frame');
});

const ECHO = `#include "stm32.h"
volatile uint32_t got, errors;
void USART2_IRQHandler(void) {
  uint32_t sr = USART2->SR;
  if (sr & (USART_SR_FE | USART_SR_ORE)) errors |= sr & (USART_SR_FE | USART_SR_ORE);
  if (sr & USART_SR_RXNE) { uint8_t c = (uint8_t) USART2->DR; got++; while (!(USART2->SR & USART_SR_TXE)) { } USART2->DR = (uint8_t) (c + 1); }
}
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB1ENR |= RCC_APB1ENR_USART2EN;
  GPIOA->MODER = (GPIOA->MODER & ~(GPIO_MODER_MODER2 | GPIO_MODER_MODER3)) | GPIO_MODER_MODER2_1 | GPIO_MODER_MODER3_1;
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~0xFF00UL) | 0x7700UL;   /* PA2 TX, PA3 RX: AF7 */
  USART2->BRR = 16000000 / 115200;
  USART2->CR1 = USART_CR1_UE | USART_CR1_TE | USART_CR1_RE | USART_CR1_RXNEIE;
  NVIC_EnableIRQ(USART2_IRQn);
  for (;;) __WFI();
}
`;

test('#6647 the receiver: a terminal\'s characters and bits on PA3 at their times, each echoed + 1 by the RXNE interrupt; a frame error; a bad start glitch ignored', async () => {
  const soc = await runC('stm32f401re', ECHO);
  soc.runTo(1e8);
  const usart = soc.byName.get('USART2');
  for (const c of 'abc') usart.receive(c.charCodeAt(0));
  soc.runTo(soc.time + 1e9);
  assert.equal(String.fromCharCode(...soc.sent.USART2.map(([x]) => x)), 'bcd');
  // bits on the RX pin: 'X' (0x58) at 115200 baud (a bit 139 cycles of 16 MHz), then a frame whose stop bit is 0
  const bit = (139 / 16) * 1e6;   // ps
  const send = (byte, stop) => {
    const levels = [0, ...Array.from({ length: 8 }, (_, i) => (byte >>> i) & 1), stop];
    for (const v of levels) { soc.setInput('PA3', v); soc.runTo(soc.time + bit); }
    soc.setInput('PA3', 1);
    soc.runTo(soc.time + 3 * bit);
  };
  soc.setInput('PA3', 1);
  soc.runTo(soc.time + 1e7);
  send(0x58, 1);
  soc.runTo(soc.time + 1e9);
  assert.equal(soc.sent.USART2.at(-1)[0], 0x59);
  send(0x41, 0);
  soc.runTo(soc.time + 1e9);
  assert.equal(soc.word('errors'), 0x02, 'FE');
  // a glitch shorter than half a bit: no start bit
  const n = soc.word('got');
  soc.setInput('PA3', 0);
  soc.runTo(soc.time + bit / 4);
  soc.setInput('PA3', 1);
  soc.runTo(soc.time + 20 * bit);
  assert.equal(soc.word('got'), n);
  assert.deepEqual(soc.cpu.log, []);
});

test('#6647 an overrun: a character arriving before the last was read sets ORE; DR written with TE off is lost, said', async () => {
  const soc = await runC('stm32f103c8', `#include "stm32.h"
int main(void) {
  RCC->APB2ENR |= RCC_APB2ENR_USART1EN;
  USART1->BRR = 8000000 / 9600;
  USART1->CR1 = USART_CR1_UE | USART_CR1_RE;
  USART1->DR = 'x';
  for (;;) __WFI();
}
`);
  soc.runTo(1e8);
  const usart = soc.byName.get('USART1');
  usart.receive(1);
  usart.receive(2);
  soc.runTo(soc.time + 5e9);
  assert.equal(usart.sr & 0x28, 0x28, 'RXNE and ORE');
  assert.equal(usart.dr, 1, 'the first kept');
  assert.deepEqual(soc.cpu.log.map((l) => l.message), ['USART1: DR written with the transmitter off (CR1\'s UE and TE): the character is lost']);
  assert.equal(soc.pinLevel('PA9'), null, 'PA9 an input at the reset: released');
});

test('#9293 regression: with parity, DR\'s MSB is the received parity bit (bit 7 of 7E1 and 7O1, bit 8 of 8E1), from the pin and from a terminal; PE on a wrong one', async () => {
  const program = (cr1) => `#include "stm32.h"
volatile uint32_t got[8], pe[8], n;
void USART2_IRQHandler(void) {
  uint32_t sr = USART2->SR;
  if (sr & USART_SR_RXNE) { uint32_t d = USART2->DR; if (n < 8) { pe[n] = sr & USART_SR_PE; got[n++] = d; } }
}
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  RCC->APB1ENR |= RCC_APB1ENR_USART2EN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER3) | GPIO_MODER_MODER3_1;
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~0xF000UL) | 0x7000UL;   /* PA3 RX: AF7 */
  USART2->BRR = 16000000 / 115200;
  USART2->CR1 = USART_CR1_UE | USART_CR1_RE | USART_CR1_RXNEIE | USART_CR1_PCE ${cr1};
  NVIC_EnableIRQ(USART2_IRQn);
  for (;;) __WFI();
}
`;
  const bit = (139 / 16) * 1e6;   // ps
  // [CR1, data bits, odd]: 'C' 0x43 (three 1s) and 'A' 0x41 (two), then 'A' with its parity wrong
  for (const [cr1, bits, odd] of [['', 7, 0], ['| USART_CR1_PS', 7, 1], ['| USART_CR1_M', 8, 0]]) {
    const soc = await runC('stm32f401re', program(cr1));
    soc.setInput('PA3', 1);
    soc.runTo(1e8);
    const parity = { 0x43: 1 ^ odd, 0x41: odd };
    const send = (c, p) => {
      for (const v of [0, ...Array.from({ length: bits }, (_, i) => (c >>> i) & 1), p, 1]) { soc.setInput('PA3', v); soc.runTo(soc.time + bit); }
      soc.runTo(soc.time + 2 * bit);
    };
    send(0x43, parity[0x43]); send(0x41, parity[0x41]); send(0x41, 1 ^ parity[0x41]);
    soc.byName.get('USART2').receive(0x43);
    soc.runTo(soc.time + 20 * bit);
    const at = (name) => [0, 1, 2, 3].map((i) => soc.bus.read(soc.sym(name) + 4 * i, 4));
    const dr = (c, p) => c | (p << bits);
    assert.deepEqual(at('got'), [dr(0x43, parity[0x43]), dr(0x41, parity[0x41]), dr(0x41, 1 ^ parity[0x41]), dr(0x43, parity[0x43])], cr1);
    assert.deepEqual(at('pe'), [0, 0, 1, 0], cr1);
    assert.deepEqual([soc.word('n'), soc.cpu.log], [4, []]);
  }
});
