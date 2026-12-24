/* lock.c: the lock example (the FPGA's: a combination lock) on the PICDEM 2 Plus, in C (its PIC16F877A at 4 MHz).
 * The code is 2 0 2 6: set a digit with the potentiometer R16, press Enter (S2), the next digit, Enter... The four digits
 * right open the lock; a wrong one locks it for a penalty (3 s, then 6 s: the seconds left on the LCD), and the third
 * wrong one sounds the alarm until reset.
 *   R16          : the digit, 0 to 9 along its travel (the FPGA's SW3..SW0: the board has no switches)
 *   S2           : Enter: the digit typed  (BTN0)
 *   S3           : Clear: the code started again, and the lock closed  (BTN1)
 *   S1           : reset  (BTN2)
 *   D3 / D4 / D5 : open / alarm / locked out  (LD0 / LD1 / LD2)
 *   P1           : the buzzer: the alarm
 *   LCD          : the digits typed on its first row; the digit, Open, the seconds of a lock-out or ALARM on its second */
#include "picdem.h"

#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, BOREN = ON
#pragma config LVP = OFF       /* no low-voltage programming: RB3 free for the LED D5 */

static const uint8_t CODE[4] = { 2, 0, 2, 6 };

enum state { TYPING, OPEN, LOCKED_OUT, ALARM };

static uint8_t state;
static uint8_t typed[4];       /* the digits typed */
static uint8_t n;              /* how many typed */
static uint8_t failures;
static uint16_t penalty;       /* a lock-out's ticks left */
static uint8_t digit;          /* the digit R16 sets */

/* a new code to type, the lock closed */
static void again(void) {
    n = 0;
    state = TYPING;
}

/* the digits typed on the first row; the digit, Open, the lock-out's seconds or ALARM on the second; the LEDs */
static void show(void) {
    lcd_at(0);
    lcd_str("Code ");
    for (uint8_t i = 0; i < 4; i++) {
        lcd_chr(i < n ? '0' + typed[i] : '_');
        lcd_chr(' ');
    }
    lcd_at(1);
    if (state == OPEN) lcd_str("Open            ");
    else if (state == ALARM) lcd_str("ALARM           ");
    else if (state == LOCKED_OUT) {
        lcd_str("Wait ");
        lcd_digits((penalty + 99) / 100, 1);   /* the seconds left, rounded up */
        lcd_str(" s        ");
    } else {
        lcd_str("Digit ");
        lcd_digits(digit, 1);
        lcd_str("         ");
    }
    uint8_t leds = 0;
    if (state == OPEN) leds |= 0x02;           /* D3: open */
    if (state == ALARM) leds |= 0x04;          /* D4: the alarm */
    if (state >= LOCKED_OUT) leds |= 0x08;     /* D5: locked out (and in the alarm) */
    PORTB = leds;
}

/* Enter: the digit typed, right or not */
static void enter(void) {
    uint8_t right = digit == CODE[n];
    typed[n++] = digit;
    if (!right) {
        if (++failures == 3) { state = ALARM; buzzer(1); }        /* the third: the alarm */
        else { state = LOCKED_OUT; penalty = 300 * failures; }    /* locked out: 3 s a failure */
    } else if (n == 4) { state = OPEN; failures = 0; }            /* the four right: open */
}

void main(void) {
    PORTB = 0;
    TRISB = 0xf1;                  /* RB1 to RB3 outputs, RB0 S3's */
    picdem_init();
    for (;;) {
        tick();
        uint8_t b = buttons();
        digit = (uint16_t)knob() * 10 >> 8;
        if (state == LOCKED_OUT) {             /* its time counted down, then a new code */
            if (--penalty == 0) again();
        } else if (state != ALARM) {           /* (the alarm: until reset) */
            if (b & S3) again();               /* Clear */
            if ((b & S2) && state != OPEN) enter();   /* (open: Clear first) */
        }
        show();
    }
}
