/* stopwatch.c: the stopwatch example (the FPGA's: a stopwatch with laps) on the PICDEM 2 Plus, in C (its PIC16F877A at
 * 4 MHz).
 *   LCD    : the time, seconds and hundredths, 00.00 to 99.99 (then 00.00 again), and running or stopped on its first
 *            row; the last lap, its number and its time, on its second
 *   S2     : start / stop  (the FPGA's BTN0)
 *   S3     : lap while running: its time kept (BTN1); clear when stopped (BTN3)
 *   D3..D5 : the laps, in binary: 1 to 7, then 0 again
 *   S1     : reset
 * D2 is not used: it is on S3's pin (RB0). */
#include "picdem.h"

#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, BOREN = ON
#pragma config LVP = OFF       /* no low-voltage programming: RB3 free for the LED D5 */

static uint16_t time;          /* in hundredths of a second */
static uint8_t running;
static uint8_t laps;           /* 0 to 99 */
static uint16_t lap;           /* the last one's time */

/* a time, SS.HH */
static void show_time(uint16_t t) {
    lcd_digits(t / 100, 2);
    lcd_chr('.');
    lcd_digits(t % 100, 2);
}

static void show_state(void) {
    lcd_at(0);
    show_time(time);
    lcd_str(running ? "    running" : "    stopped");
}

static void show_lap(void) {
    lcd_at(1);
    if (!laps) lcd_str("No laps         ");
    else {
        lcd_str("Lap ");
        lcd_digits(laps, 2);
        lcd_str("  ");
        show_time(lap);
    }
    PORTB = (laps & 7) << 1;       /* RB1 to RB3: D3 to D5 */
}

void main(void) {
    PORTB = 0;
    TRISB = 0xf1;                  /* RB1 to RB3 outputs, RB0 S3's */
    picdem_init();
    show_state();
    show_lap();
    for (;;) {
        tick();                    /* a hundredth of a second */
        if (running && ++time == 10000) time = 0;
        uint8_t b = buttons();
        if (b & S2) running ^= 1;
        if (b & S3) {
            if (!running) { time = 0; laps = 0; }
            else if (laps < 99) { laps++; lap = time; }
            show_lap();
        }
        show_state();
    }
}
