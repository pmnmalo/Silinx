// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A program for the Arduino Uno R4 WiFi's LED matrix (#10124), the tests': test/uno-r4-wifi.test.js runs it on the bench,
// test/ui/uno-r4-wifi.test.js on the page's drawing.
import { MATRIX_LEDS, MATRIX_PINS } from '../core/uno-r4-matrix.js';

/** The program showing `frame` (96 bits, the first LED the first word's bit 0): its LEDs scanned one each 100 µs SysTick, the
 *  pins' tables made of the board's map; not `full`, each lit half of its time. */
export const SCAN = (frame, full = true) => `#include "ra4m1.h"
static const uint8_t led[96][2] = {${MATRIX_LEDS.map(([a, k]) => `{${a},${k}}`).join(',')}};
static const uint8_t port[11] = {${MATRIX_PINS.map((p) => p[1]).join(',')}}, bit[11] = {${MATRIX_PINS.map((p) => +p.slice(2)).join(',')}};
static const uint32_t frame[3] = {${frame.map((v) => `0x${v.toString(16)}U`).join(',')}};
static void drive(uint32_t i, uint32_t v) {
  uint32_t x = (1U << bit[i]) << 16 | (1U << bit[i]);
  if (port[i]) R_PORT2->PCNTR1 |= v ? x : x & 0xFFFFU; else R_PORT0->PCNTR1 |= v ? x : x & 0xFFFFU;
}
static void dark(void) { R_PORT0->PCNTR1 = 0; R_PORT2->PCNTR1 = 0; }
void SysTick_Handler(void) {
  static uint32_t i;
  ${full ? 'if (++i == 96) i = 0;' : 'static uint32_t half; half ^= 1; if (half) { dark(); return; } if (++i == 96) i = 0;'}
  dark();
  if (frame[i >> 5] >> (i & 31) & 1) { drive(led[i][1], 0); drive(led[i][0], 1); }
}
int main(void) { SysTick_Config(SystemCoreClock / ${full ? 10000 : 20000}); for (;;) __WFI(); }
`;
