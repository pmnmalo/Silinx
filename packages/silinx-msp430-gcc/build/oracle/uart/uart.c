// UART: 9600 baud from a 1 MHz SMCLK; a greeting, then every byte received echoed back in upper case.
#include <msp430.h>
#include <ctype.h>

#if defined(__MSP430G2553__)
#define UCTL1  UCA0CTL1
#define UBR0   UCA0BR0
#define UBR1   UCA0BR1
#define UMCTL  UCA0MCTL
#define UTXBUF UCA0TXBUF
#define URXBUF UCA0RXBUF
#define TX_READY (IFG2 & UCA0TXIFG)
#define RX_READY (IFG2 & UCA0RXIFG)
#else
#define UCTL1  UCA0CTLW0
#define UBR0   UCA0BR0
#define UBR1   UCA0BR1
#define UMCTL  UCA0MCTLW
#define UTXBUF UCA0TXBUF
#define URXBUF UCA0RXBUF
#define TX_READY (UCA0IFG & UCTXIFG)
#define RX_READY (UCA0IFG & UCRXIFG)
#endif

static void put(char c)
{
    while (!TX_READY)
        ;
    UTXBUF = c;
}

static void puts_uart(const char *s)
{
    while (*s)
        put(*s++);
}

int main(void)
{
    WDTCTL = WDTPW | WDTHOLD;
#if defined(__MSP430G2553__)
    BCSCTL1 = CALBC1_1MHZ;
    DCOCTL = CALDCO_1MHZ;
    P1SEL = BIT1 | BIT2;
    P1SEL2 = BIT1 | BIT2;
    UCTL1 |= UCSWRST;
    UCTL1 |= UCSSEL_2;
    UBR0 = 104;
    UBR1 = 0;
    UMCTL = UCBRS0;
    UCTL1 &= ~UCSWRST;
#else
    P1SEL0 |= BIT4 | BIT5;
    PM5CTL0 &= ~LOCKLPM5;
    UCTL1 |= UCSWRST;
    UCTL1 |= UCSSEL__SMCLK;
    UBR0 = 6;
    UBR1 = 0;
    UMCTL = 0x2000 | UCOS16 | UCBRF_8;
    UCTL1 &= ~UCSWRST;
#endif
    puts_uart("Hello from the LaunchPad\r\n");
    for (;;) {
        while (!RX_READY)
            ;
        put(toupper(URXBUF));
    }
}
