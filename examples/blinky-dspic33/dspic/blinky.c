/* blinky.c: the blinky example (the FPGA's: a knight rider and its steps counted in decimal) on the Explorer 16/32, in
 * C (its dsPIC33EP512MU810 at Fcy 3.685 MHz: its FRC, 7.37 MHz, divided by 2; the watchdog off), built by XC16.
 *   LEDs D3..D10 : a knight rider (one LED going to and fro), or the steps in binary
 *   LCD          : the mode on its first row; the steps counted in decimal, 0000 to 9999, and the speed on its second
 *   S3           : the mode: knight rider or binary counter
 *   S4 / S6      : faster / slower (8 speeds: a step every 2^speed x 10 ms, from 10 ms to 1.28 s; 5 at the start)
 *   MCLR         : reset
 * The FPGA's switches (reset, pause, invert) are the Explorer's MCLR button, or not here: it has no switches. */
#include <xc.h>
#include "explorer.h"

#pragma config FNOSC = FRC    /* its own oscillator, 7.37 MHz */
#pragma config FWDTEN = OFF   /* the watchdog off */
#pragma config JTAGEN = OFF   /* the JTAG port off: RA0, RA1, RA4 and RA5 the LEDs D3, D4, D7, D8 */

static uint8_t knight;        /* the knight's LED, 0 (D3) to 7 (D10) */
static uint8_t down;          /* its way: 0 up, 1 down */
static uint8_t binary;        /* the mode: 0 knight rider, 1 binary counter */
static uint8_t speed = 5;     /* a step every 2^speed ticks */
static uint16_t steps;        /* 0 to 9999 */

/* the mode on the first row */
static void title(void) {
    lcd_at(0);
    lcd_str(binary ? "Binary counter  " : "Knight rider    ");
}

/* the steps (4 digits) and the speed on the second row */
static void show(void) {
    lcd_at(1);
    lcd_str("Steps ");
    lcd_digits(steps, 4);
    lcd_str("  sp ");
    lcd_digits(speed, 1);
    lcd_spaces(2);
}

/* the knight moved on, the steps counted, shown */
static void step(void) {
    if (!down) { if (++knight == 7) down = 1; }   /* at D10: back down */
    else if (--knight == 0) down = 0;             /* at D3: back up */
    if (++steps == 10000) steps = 0;              /* 9999, then 0000 */
    LATA = binary ? steps : 1 << knight;          /* the knight's LED, or the steps in binary */
    show();
}

int main(void) {
    explorer_init(0xff00);    /* RA0..RA7 outputs: the LEDs */
    LATA = 1;                 /* D3, the knight's first place */
    title();
    show();
    uint16_t ticks = 0;
    for (;;) {
        tick();
        uint16_t b = buttons();
        if (b & S3) { binary ^= 1; title(); }
        if ((b & S4) && speed > 0) { speed--; show(); }
        if ((b & S6) && speed < 7) { speed++; show(); }
        if (++ticks >= 1u << speed) { ticks = 0; step(); }
    }
}
