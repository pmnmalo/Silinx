/* board.c: the shield on an MSP-EXP430FR2433 (its MSP430FR2433 at 7.995 MHz, the DCO locked by the FLL to REFO,
 * 244 x 32768 Hz): the 74HC595s on P2.0..P2.2 (shield.c), BTN0..BTN3 on P1.0..P1.3, SW0..SW3 on P1.6, P1.7, P2.4 and
 * P2.5 (P2.3 and P2.7 left to S1 and S2); its USB serial port eUSCI_A0 (P1.4 TXD, P1.5 RXD: the eZ-FET's backchannel
 * UART) at 9600 8N1. */
#include <msp430.h>
#include "shield.h"
#include "board.h"

void board_init(void) {
  WDTCTL = WDTPW | WDTHOLD;
  CSCTL3 = SELREF__REFOCLK;            /* the FLL's reference: REFO */
  CSCTL1 = DCORSEL_3;                  /* the DCO's 8 MHz range */
  CSCTL2 = FLLD_0 | 243;               /* DCOCLKDIV (MCLK, SMCLK) = 244 x 32768 Hz */
  /* the inputs pulled down: off with no shield (its pull-downs and switches win) */
  P1DIR &= ~(BIT0 | BIT1 | BIT2 | BIT3 | BIT6 | BIT7);
  P1OUT &= ~(BIT0 | BIT1 | BIT2 | BIT3 | BIT6 | BIT7);
  P1REN |= BIT0 | BIT1 | BIT2 | BIT3 | BIT6 | BIT7;
  P2DIR &= ~(BIT4 | BIT5);
  P2OUT &= ~(BIT4 | BIT5);
  P2REN |= BIT4 | BIT5;
  P1SEL0 |= BIT4 | BIT5;
  UCA0CTLW0 = UCSWRST | UCSSEL__SMCLK;
  UCA0BRW = 52;                        /* 7995392 / 9600 = 832.85: UCOS16, UCBR 52, UCBRF 0, UCBRS 0xEE */
  UCA0MCTLW = 0xEE00 | UCOS16;
  UCA0CTLW0 &= ~UCSWRST;
  UCA0IE |= UCRXIE;
  PM5CTL0 &= ~LOCKLPM5;                /* the pins' settings on */
}

/* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7 */
uint16_t board_inputs(void) {
  uint8_t p1 = P1IN, p2 = P2IN;
  return (uint16_t) (p1 & 15) | (uint16_t) (((p1 >> 6) & 3) << 4) | (uint16_t) (((p2 >> 4) & 3) << 6);
}

void board_putc(int c) {
  while (!(UCA0IFG & UCTXIFG)) { }
  UCA0TXBUF = (uint8_t) c;
}

void __attribute__((interrupt(USCI_A0_VECTOR))) received(void) {
  if (UCA0IV == USCI_UART_UCRXIFG) board_received(UCA0RXBUF);
}
