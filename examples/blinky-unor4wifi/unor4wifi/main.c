/* main.c: the blinky example (the FPGA's: a knight rider and its steps counted in decimal) on an Arduino Uno R4 with its
 * shield, in C (Silinx's ra4m1.h; the shield's functions in shield.c and board.c).
 *   LD0..LD7  : a knight rider (one LED going to and fro), or (SW1) the steps in binary; SW3 inverts them
 *   own LED   : the board's own, where the shield leaves one free: on, off at each step
 *   LCD       : the mode on its first row; the steps counted in decimal, 0000 to 9999, and the speed on its second
 *   BTN1/BTN0 : faster / slower (8 speeds, 80 / 2^speed steps a second, from 80 to 0.6; 5, 2.5 a second, at the start)
 *   SW0       : reset (the steps 0000, the knight at LD0)
 *   SW2       : pause */
#include "ra4m1.h"
#include "shield.h"

int main(void) {
  shield_init();
  int pos = 0, way = 1, speed = 5;
  uint32_t steps = 0, last = millis();
  char row[17];
  for (;;) {
    uint32_t b = pressed();
    if ((b & 2) && speed > 0) speed--;
    if ((b & 1) && speed < 7) speed++;
    if (sw(0)) { pos = 0; way = 1; steps = 0; }
    else if (!sw(2) && millis() - last >= (1000UL << speed) / 80) {
      last = millis();
      steps = (steps + 1) % 10000;
      if (pos + way < 0 || pos + way > 7) way = -way;
      pos += way;
    }
    uint32_t shown = sw(1) ? (steps & 0xFF) : 1UL << pos;
    leds(sw(3) ? shown ^ 0xFF : shown);
    own_led(steps & 1);
    lcd_row(0, sw(1) ? "Binary counter" : "Knight rider");
    char *p = put_dec(put_str(row, "Steps "), steps, 4);
    put_dec(put_str(p, "  sp "), (uint32_t) speed, 1);
    lcd_row(1, row);
    sleep_ms(10);
  }
}
