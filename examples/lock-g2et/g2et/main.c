/* main.c: the lock example (the FPGA's: a combination lock) on an MSP430 LaunchPad with its shield, in C. The code is
 * 2 0 2 6: set a digit on the switches, press Enter, the next digit, Enter... The four digits right open the lock; a
 * wrong one locks it for a penalty (3 s, then 6 s: the seconds left on the LCD), and the third wrong one sounds the
 * alarm until reset.
 *   SW3..SW0        : the digit, in binary
 *   BTN0            : Enter: the digit typed
 *   BTN1            : Clear: the code started again (and the lock closed)
 *   BTN2            : reset
 *   LD0 / LD1 / LD2 : open / alarm / locked out
 *   LD7..LD4        : the digit
 *   LCD             : the digits typed on its first row; the digit, Open, the seconds of a lock-out or ALARM on its
 *                     second */
#include <msp430.h>
#include "shield.h"

static const uint32_t CODE[] = { 2, 0, 2, 6 };
enum { ENTERING, OPEN, LOCKED, ALARM };

static uint32_t typed[4], ntyped, right;
static int state = ENTERING;

static void again(void) { ntyped = 0; right = 0; state = ENTERING; }

int main(void) {
  shield_init();
  uint32_t fails = 0, until = 0;
  char row[17];
  for (;;) {
    uint32_t b = pressed();
    uint32_t digit = sw(0) | sw(1) << 1 | sw(2) << 2 | sw(3) << 3;
    if (b & 4) { again(); fails = 0; }
    else if (state == LOCKED && (int32_t) (until - millis()) <= 0) again();
    else if ((state == ENTERING || state == OPEN) && (b & 2)) again();
    else if (state == ENTERING && (b & 1)) {
      if (ntyped < 4) typed[ntyped++] = digit;
      if (digit == CODE[right]) {
        if (++right == 4) { state = OPEN; fails = 0; }
      } else if (++fails == 3) state = ALARM;
      else { state = LOCKED; until = millis() + 3000 * fails; }
    }
    leds(digit << 4 | (state == OPEN) | (state == ALARM) << 1 | (state == LOCKED || state == ALARM) << 2);
    char *p = put_str(row, "Code");
    for (uint32_t i = 0; i < 4; i++) p = i < ntyped ? put_dec(put_str(p, " "), typed[i], 0) : put_str(p, " _");
    lcd_row(0, row);
    if (state == OPEN) lcd_row(1, "Open");
    else if (state == LOCKED) { put_str(put_dec(put_str(row, "Wait "), (until - millis() + 999) / 1000, 0), " s"); lcd_row(1, row); }
    else if (state == ALARM) lcd_row(1, "ALARM");
    else { put_dec(put_str(row, "Digit "), digit, 0); lcd_row(1, row); }
    sleep_ms(10);
  }
}
