/* picdem.c: the PICDEM 4's parts, for the examples' programs: its LEDs on RB4 to RB7, its buttons and a tick of 10 ms
 * (Timer2). The LEDs on RA0 to RA3 are not used: the potentiometers are on the same pins. */
#include "picdem.h"

void leds(uint8_t v) { PORTB = v << 4; }

void picdem_init(void) {
    PORTB = 0;
    CMCON = 7;                     /* the comparators off: RA0 to RA3 digital */
    TRISB = 0x0f;                  /* RB4 to RB7 outputs: the LEDs */
    PR2 = 124;                     /* 125 x 16 us: 2 ms (the device's own oscillator, 4 MHz) */
    T2CON = 0x26;                  /* Timer2 on, 1:16; its flag each fifth time: 10 ms */
}

void tick(void) {
    while (!PIR1bits.TMR2IF) ;
    PIR1bits.TMR2IF = 0;
}

uint8_t buttons(void) {
    static uint8_t held, before;   /* those held; the pins' last reading */
    uint8_t now = 0, pressed = 0;
    if (!PORTAbits.RA4) now |= S1;
    if (!PORTBbits.RB0) now |= S3;
    if (now == before) {           /* the same twice, 10 ms apart: no bounce */
        pressed = now & ~held;
        held = now;
    }
    before = now;
    return pressed;
}
