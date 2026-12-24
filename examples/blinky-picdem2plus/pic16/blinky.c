/* blinky.c: the blinky example (the FPGA's: a knight rider and its steps counted in decimal) on the PICDEM 2 Plus, in C
 * (its PIC16F877A at 4 MHz).
 *   LEDs D3..D5 : a knight rider (one LED going to and fro), or the steps in binary
 *   LCD         : the mode on its first row; the steps counted in decimal, 0000 to 9999, and the speed on its second
 *   S2          : the mode: knight rider or binary counter
 *   S3          : faster (8 speeds: a step every 2^speed x 10 ms, from 1.28 s to 10 ms, then 1.28 s again; 5 at the start)
 *   S1          : reset
 * D2 is not used: it is on S3's pin (RB0). */
#include "picdem.h"

#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, BOREN = ON
#pragma config LVP = OFF       /* no low-voltage programming: RB3 free for the LED D5 */

static uint8_t knight;         /* the knight's LED, 0 (D3) to 2 (D5) */
static uint8_t down;           /* its way: 0 up, 1 down */
static uint8_t binary;         /* the mode: 0 knight rider, 1 binary counter */
static uint8_t speed = 5;      /* a step every 2^speed ticks */
static uint16_t steps;         /* 0 to 9999 */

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
}

/* the knight moved on, the steps counted, shown */
static void step(void) {
    if (!down) { if (++knight == 2) down = 1; }   /* at D5: back down */
    else if (--knight == 0) down = 0;             /* at D3: back up */
    if (++steps == 10000) steps = 0;              /* 9999, then 0000 */
    uint8_t leds = binary ? (uint8_t)steps & 7 : 1 << knight;
    PORTB = leds << 1;                            /* RB1 to RB3: D3 to D5 */
    show();
}

void main(void) {
    PORTB = 0x02;                  /* D3, the knight's first place */
    TRISB = 0xf1;                  /* RB1 to RB3 outputs, RB0 S3's */
    picdem_init();
    title();
    show();
    uint8_t ticks = 0;
    for (;;) {
        tick();
        uint8_t b = buttons();
        if (b & S2) { binary ^= 1; title(); }
        if (b & S3) { speed = speed ? speed - 1 : 7; show(); }
        if (++ticks >= 1 << speed) { ticks = 0; step(); }
    }
}
