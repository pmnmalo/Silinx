/* board.c: the shield on an MSP-EXP430G2ET (its MSP430G2553 at 8 MHz, the DCO by its calibration constants): the
 * 74HC595s on P2.0..P2.2 (shield.c), BTN0..BTN3 on P1.4..P1.7, SW0..SW3 on P2.3, P2.4, P2.5 and P1.0 (P1.3 left to
 * S1 and its pull-up, P2.6 and P2.7 to XIN and XOUT); its USB serial port USCI_A0 (P1.2 TXD, P1.1 RXD: the eZ-FET's
 * backchannel UART) at 9600 8N1. */
#include <msp430.h>
#include "shield.h"
#include "board.h"

void board_init(void) {
  WDTCTL = WDTPW | WDTHOLD;
  BCSCTL1 = CALBC1_8MHZ;
  DCOCTL = CALDCO_8MHZ;
  /* the inputs pulled down: off with no shield (its pull-downs and switches win) */
  P1DIR &= ~(BIT0 | BIT4 | BIT5 | BIT6 | BIT7);
  P1OUT &= ~(BIT0 | BIT4 | BIT5 | BIT6 | BIT7);
  P1REN |= BIT0 | BIT4 | BIT5 | BIT6 | BIT7;
  P2DIR &= ~(BIT3 | BIT4 | BIT5);
  P2OUT &= ~(BIT3 | BIT4 | BIT5);
  P2REN |= BIT3 | BIT4 | BIT5;
  P1SEL |= BIT1 | BIT2;
  P1SEL2 |= BIT1 | BIT2;
  UCA0CTL1 = UCSWRST | UCSSEL_2;
  UCA0BR0 = 833 & 0xFF;                /* 8 MHz / 9600 = 833.3: UCBR 833, UCBRS 2 */
  UCA0BR1 = 833 >> 8;
  UCA0MCTL = UCBRS_2;
  UCA0CTL1 &= ~UCSWRST;
  IE2 |= UCA0RXIE;
}

/* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7 */
uint16_t board_inputs(void) {
  uint8_t p1 = P1IN, p2 = P2IN;
  return (uint16_t) ((p1 >> 4) & 15) | (uint16_t) (((p2 >> 3) & 7) << 4) | (uint16_t) ((p1 & 1) << 7);
}

void board_putc(int c) {
  while (!(IFG2 & UCA0TXIFG)) { }
  UCA0TXBUF = (uint8_t) c;
}

void __attribute__((interrupt(USCIAB0RX_VECTOR))) received(void) { board_received(UCA0RXBUF); }
