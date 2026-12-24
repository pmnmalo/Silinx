/* clock.c: the clock example (the FPGA's: a digital clock set with the buttons) on the PICDEM 2 Plus, in C (its
 * PIC16F877A at 4 MHz). Its seconds are the board's own watch crystal's (Y3, 32.768 kHz on RC0 and RC1): Timer1 counts
 * it, and interrupts the program at each second.
 *   LCD : hours, minutes and seconds, HH:MM:SS, on its first row
 *   S2  : hours + 1  (the FPGA's BTN3)
 *   S3  : minutes + 1, the seconds to 0  (BTN2 and BTN1)
 *   D3  : on in each second's first half  (LD7)
 *   S1  : reset (00:00:00) (SW0)
 * 24-hour only: the FPGA's 12-hour switch (SW1) is not here, the board has no switches. */
#include "picdem.h"

#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, BOREN = ON
#pragma config LVP = OFF       /* no low-voltage programming: RB3 free for the LED D5 */

static volatile uint8_t passed;   /* the seconds passed that the program has not counted yet */
static uint8_t seconds, minutes, hours;

/* each second: Timer1 has counted 32768; it counts on, from half way again (its low byte as it is: nothing lost) */
void __interrupt() second(void) {
    TMR1H |= 0x80;
    PIR1bits.TMR1IF = 0;
    passed++;
}

/* a second more */
static void count(void) {
    if (++seconds < 60) return;
    seconds = 0;
    if (++minutes < 60) return;
    minutes = 0;
    if (++hours == 24) hours = 0;
}

static void show(void) {
    lcd_at(0);
    lcd_str("    ");
    lcd_digits(hours, 2);
    lcd_chr(':');
    lcd_digits(minutes, 2);
    lcd_chr(':');
    lcd_digits(seconds, 2);
}

/* Timer1 from the start of a second */
static void restart(void) {
    T1CONbits.TMR1ON = 0;
    TMR1L = 0;
    TMR1H = 0x80;
    PIR1bits.TMR1IF = 0;
    passed = 0;
    T1CONbits.TMR1ON = 1;
}

void main(void) {
    PORTB = 0;
    TRISB = 0xf1;                  /* RB1 to RB3 outputs, RB0 S3's */
    picdem_init();
    T1CON = 0x0e;                  /* Timer1: its own oscillator, not synchronised, 1:1 */
    restart();
    PIE1bits.TMR1IE = 1;
    INTCONbits.PEIE = 1;
    ei();
    show();
    for (;;) {
        tick();
        uint8_t b = buttons(), now = 0;
        di();
        now = passed;
        passed = 0;
        ei();
        while (now) { count(); now--; }
        if ((b & S2) && ++hours == 24) hours = 0;
        if (b & S3) {
            if (++minutes == 60) minutes = 0;          /* the hours as they are */
            seconds = 0;
            di();
            restart();
            ei();
        }
        PORTBbits.RB1 = !(TMR1H & 0x40);               /* D3: the second's first half */
        show();
    }
}
