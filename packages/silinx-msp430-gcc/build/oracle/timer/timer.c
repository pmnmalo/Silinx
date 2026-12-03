// Timer: Timer_A's CCR0 interrupt every 1000 cycles of SMCLK counts ticks and toggles an LED every 500; LPM0 between.
#include <msp430.h>
#include <stdint.h>

volatile uint16_t ticks;
volatile uint32_t seconds;

int main(void)
{
    WDTCTL = WDTPW | WDTHOLD;
    P1DIR |= BIT0 | BIT6;
#ifdef LOCKLPM5
    PM5CTL0 &= ~LOCKLPM5;
#endif
    TA0CCR0 = 999;
    TA0CCTL0 = CCIE;
    TA0CTL = TASSEL_2 | MC_1 | TACLR;   // SMCLK, up mode
    __bis_SR_register(LPM0_bits | GIE);
    return 0;
}

#if defined(TIMER0_A0_VECTOR)
void __attribute__((interrupt(TIMER0_A0_VECTOR))) tick(void)
#else
void __attribute__((interrupt(TIMERA0_VECTOR))) tick(void)
#endif
{
    if (++ticks == 500) {
        ticks = 0;
        seconds++;
        P1OUT ^= BIT0;
    }
}
