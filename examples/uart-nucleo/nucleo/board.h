/* board.h: the board's side of the shield (board.c): its core's clock, its pins and its serial port */
#ifndef BOARD_H
#define BOARD_H
#include <stdint.h>

#define BOARD_HZ 16000000UL   /* the core's clock: its internal oscillator, the HSI */

void board_init(void);                        /* the pins and the serial port */
uint32_t board_buttons(void);                 /* BTN0..BTN3 now: bit i BTNi's */
void board_lcd(int rs, int e, uint32_t d);    /* the LCD's RS, E and D4..D7 (d's bits 0..3) */
void board_putc(int c);                       /* a character sent */
void board_received(int c);                   /* a character received (shield.c: called by the USART's interrupt) */
#endif
