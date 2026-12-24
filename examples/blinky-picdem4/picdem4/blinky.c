/* blinky.c: the blinky example (the FPGA's: a knight rider) on the PICDEM 4, in C (its PIC16F628A at 4 MHz, its own
 * oscillator).
 *   LEDs D8, D10, D12, D14 : a knight rider (one LED going to and fro), or the steps in binary
 *   S1                     : the mode: knight rider or binary counter
 *   S3                     : faster (8 speeds: a step every 2^speed x 10 ms, from 1.28 s to 10 ms, then 1.28 s again; 5 at
 *                            the start)
 *   S2                     : reset */
#include "picdem.h"

#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = ON, BOREN = ON   /* the device's own oscillator */
#pragma config LVP = OFF       /* no low-voltage programming: RB4 free for the LED D8 */

static uint8_t knight;         /* the knight's LED, 0 (D8) to 3 (D14) */
static uint8_t down;           /* its way: 0 up, 1 down */
static uint8_t binary;         /* the mode: 0 knight rider, 1 binary counter */
static uint8_t speed = 5;      /* a step every 2^speed ticks */
static uint8_t steps;

/* the knight moved on, the steps counted */
static void step(void) {
    if (!down) { if (++knight == 3) down = 1; }   /* at D14: back down */
    else if (--knight == 0) down = 0;             /* at D8: back up */
    steps++;
    leds(binary ? steps : 1 << knight);
}

void main(void) {
    picdem_init();
    leds(1);                       /* D8, the knight's first place */
    uint8_t ticks = 0;
    for (;;) {
        tick();
        uint8_t b = buttons();
        if (b & S1) binary ^= 1;
        if (b & S3) speed = speed ? speed - 1 : 7;
        if (++ticks >= 1 << speed) { ticks = 0; step(); }
    }
}
