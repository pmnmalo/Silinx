// Blink: LED1 (P1.0) toggled by a busy loop, as a LaunchPad's first program.
#include <msp430.h>

int main(void)
{
    WDTCTL = WDTPW | WDTHOLD;           // the watchdog stopped
#ifdef LOCKLPM5
    PM5CTL0 &= ~LOCKLPM5;               // (FRAM devices: the pins' settings take effect)
#endif
    P1DIR |= BIT0;
    P1OUT &= ~BIT0;
    for (;;) {
        P1OUT ^= BIT0;
        __delay_cycles(100000);
    }
}
