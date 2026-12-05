/* main.c: the stopwatch example (the FPGA's: a stopwatch with lap memory) on an MSP430 LaunchPad with its shield, in C.
 *   LCD  : the time, seconds and hundredths, 00.00 to 99.99 (then 00.00 again), on its first row (a lap's while the laps
 *          are recalled); the laps stored, and running or stopped, on its second
 *   BTN0 : start / stop (while recalling the laps: back to the running time)
 *   BTN1 : lap: the time stored (up to 99 laps); LD0..LD7 count the laps
 *   BTN2 : clear (when stopped): the time and the laps
 *   BTN3 : recall: the stored laps one after the other (LD0..LD7: the lap's number), then back
 *   SW0  : reset */
#include <msp430.h>
#include "shield.h"

static int running;
static uint32_t base, started;   /* base: the hundredths counted before the last start */

static uint32_t now(void) { return (base + (running ? (millis() - started) / 10 : 0)) % 10000; }

int main(void) {
  shield_init();
  static uint16_t laps[99];   /* (16 bits: the G2553's 512 bytes of RAM) */
  uint32_t nlaps = 0, recall = 0;
  char row[17];
  for (;;) {
    uint32_t b = pressed();
    if (sw(0)) { running = 0; base = 0; nlaps = 0; recall = 0; }
    if (b & 1) {
      if (recall) recall = 0;
      else if (running) { base = now(); running = 0; }
      else { started = millis(); running = 1; }
    }
    if ((b & 2) && running && nlaps < 99) laps[nlaps++] = now();
    if ((b & 4) && !running) { base = 0; nlaps = 0; recall = 0; }
    if ((b & 8) && nlaps) recall = (recall + 1) % (nlaps + 1);
    uint32_t t = recall ? laps[recall - 1] : now();
    leds(recall ? recall : nlaps);
    char *p = recall ? put_str(put_dec(put_str(row, "Lap "), recall, 2), "  ") : put_str(row, "Time    ");
    put_dec(put_str(put_dec(p, t / 100, 2), "."), t % 100, 2);
    lcd_row(0, row);
    put_str(put_str(put_dec(put_str(row, "Laps "), nlaps, 2), "  "), running ? "running" : "stopped");
    lcd_row(1, row);
    sleep_ms(10);
  }
}
