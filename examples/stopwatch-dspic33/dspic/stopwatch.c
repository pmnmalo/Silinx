/* stopwatch.c: the stopwatch example (the FPGA's: a stopwatch with lap memory) on the Explorer 16/32, in C (its
 * dsPIC33EP512MU810 at Fcy 3.685 MHz: its FRC, 7.37 MHz, divided by 2; the watchdog off), built by XC16.
 *   LCD         : the time, seconds and hundredths, 00.00 to 99.99 (then 00.00 again), on its first row (a lap's while
 *                 the laps are recalled); the laps stored, and running or stopped, on its second
 *   S3          : start / stop (while recalling the laps: back to the running time)  (the FPGA's BTN0)
 *   S4          : lap: the time stored (up to 99 laps, in the dsPIC33's RAM); D3..D9 count the laps  (BTN1)
 *   S6          : clear (when stopped): the time and the laps  (BTN2)
 *   S5          : recall: the stored laps one after the other (D3..D9: the lap's number), then back  (BTN3)
 *   MCLR        : reset (SW0)
 * S5's pin is D10's too (RA7): an input here, so D10 is not used. */
#include <xc.h>
#include "explorer.h"

#pragma config FNOSC = FRC    /* its own oscillator, 7.37 MHz */
#pragma config FWDTEN = OFF   /* the watchdog off */
#pragma config JTAGEN = OFF   /* the JTAG port off: RA0, RA1, RA4 and RA5 the LEDs D3, D4, D7, D8 */

static uint8_t running;
static uint16_t time;         /* in hundredths of a second */
static uint16_t laps[99];     /* the laps' times */
static uint8_t stored;        /* the laps stored */
static uint8_t recalled;      /* the lap recalled, 1 to stored; 0 not recalling */

/* the time (or the lap recalled) on the first row, the laps and the state on the second, the LEDs */
static void show(void) {
    uint16_t t = time;
    lcd_at(0);
    if (recalled) {
        lcd_str("Lap ");
        lcd_digits(recalled, 2);
        lcd_spaces(2);
        t = laps[recalled - 1];
    } else lcd_str("Time    ");
    lcd_digits(t / 100, 2);
    lcd_chr('.');
    lcd_digits(t % 100, 2);
    lcd_spaces(3);
    lcd_at(1);
    lcd_str("Laps ");
    lcd_digits(stored, 2);
    lcd_str(running ? "  running" : "  stopped");
    LATA = recalled ? recalled : stored;   /* D3..D9: the laps, or the lap recalled */
}

int main(void) {
    explorer_init(0xff80);    /* RA0..RA6 outputs (D3..D9), RA7 an input (S5) */
    show();
    for (;;) {
        tick();
        uint16_t b = buttons();
        if (b & S3) {                                           /* start / stop, or back from the laps */
            if (recalled) recalled = 0;
            else running ^= 1;
        }
        if ((b & S4) && running && stored < 99) laps[stored++] = time;   /* a lap, while running */
        if ((b & S6) && !running) { time = 0; stored = 0; recalled = 0; }   /* clear, when stopped */
        if ((b & S5) && stored && ++recalled > stored) recalled = 0;    /* the next lap recalled, then back */
        if (running && ++time == 10000) time = 0;               /* a hundredth more */
        show();
    }
}
