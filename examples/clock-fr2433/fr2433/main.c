/* main.c: the clock example (the FPGA's: a digital clock set with the buttons) on an MSP430 LaunchPad with its shield, in C.
 *   LCD     : hours and minutes, HH:MM (the colon blinks every second), on its first row; what it shows on its second
 *   BTN3    : hours + 1
 *   BTN2    : minutes + 1
 *   BTN1    : seconds to 0 (press it when the minute changes on another clock: synchronised)
 *   BTN0    : minutes and seconds (MM:SS) instead of hours and minutes, and back
 *   SW0     : reset (00:00)
 *   SW1     : 12-hour display (1:00 to 12:59; LD6 lit after noon); 24-hour when off
 *   LD5-LD0 : the seconds, in binary; LD7 blinks with the seconds */
#include <msp430.h>
#include "shield.h"

int main(void) {
  shield_init();
  uint32_t h = 0, m = 0, s = 0, tick = millis();
  int mmss = 0;
  char row[17];
  for (;;) {
    uint32_t b = pressed();
    if (sw(0)) { h = m = s = 0; tick = millis(); }
    if (b & 8) h = (h + 1) % 24;
    if (b & 4) m = (m + 1) % 60;
    if (b & 2) { s = 0; tick = millis(); }
    if (b & 1) mmss = !mmss;
    while (millis() - tick >= 1000) {
      tick += 1000;
      if (++s == 60) { s = 0; if (++m == 60) { m = 0; h = (h + 1) % 24; } }
    }
    int first = millis() - tick < 500;
    uint32_t hh = sw(1) ? (h % 12 ? h % 12 : 12) : h;
    leds(s | (sw(1) && h >= 12 ? 0x40 : 0) | (first ? 0x80 : 0));
    uint32_t a = mmss ? m : hh, c = mmss ? s : m;
    put_dec(put_str(put_dec(put_str(row, "     "), a, 2), first ? ":" : " "), c, 2);
    lcd_row(0, row);
    lcd_row(1, mmss ? "Minutes:seconds" : !sw(1) ? "24-hour" : h >= 12 ? "12-hour PM" : "12-hour AM");
    sleep_ms(10);
  }
}
