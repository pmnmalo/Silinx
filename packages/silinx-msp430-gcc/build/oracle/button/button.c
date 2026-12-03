// Button: a port interrupt toggles an LED; the CPU sleeps in LPM4 between presses.
#include <msp430.h>

#if defined(__MSP430G2553__)
#define BTN_DIR P1DIR
#define BTN_REN P1REN
#define BTN_OUT P1OUT
#define BTN_IE  P1IE
#define BTN_IES P1IES
#define BTN_IFG P1IFG
#define BTN     BIT3
#define BTN_VECTOR PORT1_VECTOR
#else
#define BTN_DIR P2DIR
#define BTN_REN P2REN
#define BTN_OUT P2OUT
#define BTN_IE  P2IE
#define BTN_IES P2IES
#define BTN_IFG P2IFG
#define BTN     BIT3
#define BTN_VECTOR PORT2_VECTOR
#endif

static volatile unsigned presses;

int main(void)
{
    WDTCTL = WDTPW | WDTHOLD;
    P1DIR |= BIT0;
    P1OUT &= ~BIT0;
    BTN_DIR &= ~BTN;
    BTN_REN |= BTN;
    BTN_OUT |= BTN;                     // a pull-up
    BTN_IES |= BTN;                     // the falling edge
#ifdef LOCKLPM5
    PM5CTL0 &= ~LOCKLPM5;
#endif
    BTN_IFG &= ~BTN;
    BTN_IE |= BTN;
    for (;;)
        __bis_SR_register(LPM4_bits | GIE);
}

void __attribute__((interrupt(BTN_VECTOR))) button_isr(void)
{
    BTN_IFG &= ~BTN;
    presses++;
    P1OUT ^= BIT0;
}
