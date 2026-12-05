/* main.c: the traffic example (the FPGA's: a pedestrian crossing) on an MSP430 LaunchPad with its shield, in C. The cars
 * have green until a pedestrian presses BTN0; then (after at least 5 s of green) yellow 2 s, all red 1 s, the
 * pedestrians' green 5 s, their green blinking 3 s (the seconds left to cross on the LCD, 8 to 1), all red 1 s, and the
 * cars' green again.
 *   LD7 / LD6 / LD5 : the cars' red / yellow / green
 *   LD1 / LD0       : the pedestrians' red / green
 *   LCD             : the phase on its first row; the seconds left to cross on its second
 *   BTN0            : "press to cross": remembered until the pedestrians get their green
 *   SW0             : reset
 *   SW1             : night mode: the cars' yellow flashes, the pedestrians' lamps are off */
#include <msp430.h>
#include "shield.h"

static const char *const NAMES[] = { "Cars: green", "Cars: yellow", "All red", "Walk", "Walk: hurry", "All red", "Night" };
static const uint32_t LENGTH[] = { 5, 2, 1, 5, 3, 1, 0 };
static const uint32_t LAMPS[] = { 0x22, 0x42, 0x82, 0x81, 0x81, 0x82, 0x40 };
enum { CARS = 0, WALK = 3, WALK_END = 4, NIGHT = 6 };

static int phase = CARS;
static uint32_t start;

static void enter(int p) { phase = p; start = millis(); }

int main(void) {
  shield_init();
  int request = 0;
  char row[17];
  start = millis();
  for (;;) {
    if (pressed() & 1) request = 1;
    if (sw(0)) { enter(CARS); request = 0; }
    else if (sw(1) != (phase == NIGHT)) enter(sw(1) ? NIGHT : CARS);
    uint32_t t = millis() - start;
    if (phase != NIGHT && t >= LENGTH[phase] * 1000 && (phase != CARS || request)) {
      enter((phase + 1) % 6);
      if (phase == WALK) request = 0;
      t = 0;
    }
    /* (2 Hz: on in each second's first and third quarter) */
    int blink = (t / 250) % 2 == 0;
    uint32_t lamps = LAMPS[phase];
    if (phase == WALK_END && !blink) lamps &= ~0x01UL;
    if (phase == NIGHT && !blink) lamps = 0;
    leds(lamps);
    lcd_row(0, NAMES[phase]);
    if (phase == WALK || phase == WALK_END) {
      char *p = put_dec(put_str(row, "Cross: "), (phase == WALK ? 8 : 3) - t / 1000, 0);
      put_str(p, " s");
      lcd_row(1, row);
    } else lcd_row(1, "");
    sleep_ms(10);
  }
}
