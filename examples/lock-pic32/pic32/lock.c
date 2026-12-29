/* lock.c: the lock example (the FPGA's: a combination lock) on the Explorer 16/32, in C (its PIC32MX360F512L at 8
 * MHz, its own oscillator, the FRC; the watchdog off).
 * The code is 2 0 2 6: set a digit with the potentiometer R6, press Enter (S3), the next digit, Enter... The four
 * digits right open the lock; a wrong one locks it for a penalty (3 s, then 6 s: the seconds left on the LCD), and the
 * third wrong one sounds the alarm until reset.
 *   R6           : the digit, 0 to 9 along its travel (the FPGA's SW3..SW0: the Explorer has no switches)
 *   S3           : Enter: the digit typed  (BTN0)
 *   S6           : Clear: the code started again, and the lock closed  (BTN1)
 *   MCLR         : reset  (BTN2)
 *   D3 / D4 / D5 : open / alarm / locked out  (LD0 / LD1 / LD2)
 *   D7..D10      : the digit, in binary  (LD4..LD7)
 *   LCD          : the digits typed on its first row; the digit, Open, the seconds of a lock-out or ALARM on its second */
#include <xc.h>
#include "explorer.h"

#pragma config FNOSC = FRC    /* its own oscillator, 8 MHz */
#pragma config FPBDIV = DIV_1 /* the peripherals at the same clock */
#pragma config FWDTEN = OFF   /* the watchdog off */

static const uint8_t CODE[4] = { 2, 0, 2, 6 };

enum state { TYPING, OPEN, LOCKED_OUT, ALARM };

static enum state state;
static uint8_t typed[4];      /* the digits typed */
static uint8_t n;             /* how many typed */
static uint8_t right;         /* the digits right so far */
static uint8_t failures;
static uint16_t penalty;      /* a lock-out's ticks left */
static uint8_t digit;         /* the digit R6 sets */

/* a new code to type, the lock closed */
static void again(void) {
    right = 0;
    n = 0;
    state = TYPING;
}

/* the digit R6 sets, 0 to 9: its 10-bit code x 10 / 1024 */
static uint8_t knob(void) {
    uint32_t start = _CP0_GET_COUNT();
    AD1CON1bits.SAMP = 1;                      /* sampling */
    while (_CP0_GET_COUNT() - start < 8) ;     /* 2 us: the core's timer counts every two clocks */
    AD1CON1bits.SAMP = 0;                      /* the conversion */
    while (!AD1CON1bits.DONE) ;
    return (ADC1BUF0 * 10) >> 10;
}

/* the digits typed on the first row; the digit, Open, the lock-out's seconds or ALARM on the second; the LEDs */
static void show(void) {
    lcd_at(0);
    lcd_str("Code ");
    for (uint8_t i = 0; i < 4; i++) {
        if (i < n) lcd_digits(typed[i], 1);
        else lcd_chr('_');
        lcd_chr(' ');
    }
    lcd_spaces(3);
    lcd_at(1);
    if (state == OPEN) lcd_str("Open            ");
    else if (state == LOCKED_OUT) {
        lcd_str("Wait ");
        lcd_digits((penalty + 99) / 100, 1);   /* the seconds left, rounded up */
        lcd_str(" s        ");
    } else if (state == ALARM) lcd_str("ALARM           ");
    else {
        lcd_str("Digit ");
        lcd_digits(digit, 1);
        lcd_spaces(9);
    }
    uint8_t leds = digit << 4;                 /* D7..D10: the digit */
    if (state == OPEN) leds |= 0x01;           /* D3: open */
    if (state == ALARM) leds |= 0x02;          /* D4: the alarm */
    if (state >= LOCKED_OUT) leds |= 0x04;     /* D5: locked out (and in the alarm) */
    LATA = leds;
}

int main(void) {
    explorer_init(0xff00);    /* RA0..RA7 outputs: the LEDs */
    AD1CHSbits.CH0SA = 5;     /* AN5: R6 (its pin, RB5, analog since the reset) */
    AD1CON3 = 0;              /* TAD 2 clocks, 250 ns */
    AD1CON1 = 0x8000;         /* the converter on, 10 bits */
    for (;;) {
        tick();
        uint16_t b = buttons();
        digit = knob();
        if (state == LOCKED_OUT) {             /* its time counted down, then a new code */
            if (--penalty == 0) again();
        } else if (state != ALARM) {           /* (the alarm: until reset) */
            if (b & S6) again();               /* Clear */
            if ((b & S3) && state != OPEN) {   /* Enter (open: Clear first) */
                typed[n++] = digit;
                if (digit != CODE[right]) {
                    if (++failures == 3) state = ALARM;   /* the third: the alarm */
                    else { state = LOCKED_OUT; penalty = 300 * failures; }   /* locked out: 3 s a failure */
                } else if (++right == 4) { state = OPEN; failures = 0; }     /* the four right: open */
            }
        }
        show();
    }
}
