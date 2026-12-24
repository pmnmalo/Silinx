/* lock.c: the lock example (the FPGA's: a combination lock) on the PICDEM 4, in C (its PIC16F628A at 4 MHz, its own
 * oscillator).
 * The code is 2 0 2 6, kept in the device's data EEPROM: S1 counts the digit up (from 0), S3 enters it, then the next
 * from 0... The four digits right open the lock; a wrong one locks it for a penalty (3 s, then 6 s), and the third wrong
 * one gives the alarm until reset.
 *   S1                : the digit + 1: 0 to 9, then 0 (the FPGA's SW3..SW0: the board has no switches)
 *   S3                : Enter: the digit typed (BTN0); when open: closed again (BTN1)
 *   S2                : reset  (BTN2)
 *   D8, D10, D12, D14 : the digit, in binary; all four on: open; D14 alone, blinking: locked out; all four blinking
 *                       fast: the alarm */
#include "picdem.h"

#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = ON, BOREN = ON   /* the device's own oscillator */
#pragma config LVP = OFF       /* no low-voltage programming: RB4 free for the LED D8 */

__EEPROM_DATA(2, 0, 2, 6, 0xff, 0xff, 0xff, 0xff);   /* the code, at 0 to 3 */

enum state { TYPING, OPEN, LOCKED_OUT, ALARM };

static uint8_t state;
static uint8_t n;              /* how many digits typed, all right */
static uint8_t failures;
static uint16_t penalty;       /* a lock-out's ticks left */
static uint8_t digit;
static uint8_t blink;          /* the ticks, 0 to 99 */

/* a new code to type, the lock closed */
static void again(void) {
    n = 0;
    digit = 0;
    state = TYPING;
}

/* Enter: the digit typed, right or not */
static void enter(void) {
    if (digit != eeprom_read(n)) {
        if (++failures == 3) state = ALARM;                       /* the third: the alarm */
        else { state = LOCKED_OUT; penalty = 300 * failures; }    /* locked out: 3 s a failure */
    } else if (++n == 4) { state = OPEN; failures = 0; }          /* the four right: open */
    digit = 0;
}

void main(void) {
    picdem_init();
    for (;;) {
        tick();
        uint8_t b = buttons();
        if (++blink == 100) blink = 0;
        switch (state) {
        case TYPING:
            if ((b & S1) && ++digit == 10) digit = 0;
            if (b & S3) enter();
            break;
        case OPEN:
            if (b & S3) again();
            break;
        case LOCKED_OUT:
            if (--penalty == 0) again();
            break;
        }
        if (state == TYPING) leds(digit);
        else if (state == OPEN) leds(15);
        else if (state == LOCKED_OUT) leds(blink < 50 ? 8 : 0);
        else leds((blink / 10) & 1 ? 0 : 15);                     /* the alarm: five times a second */
    }
}
