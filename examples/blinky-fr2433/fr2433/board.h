/* board.h: the LaunchPad's side of the shield (board.c): its clock, its inputs and its serial port */
#ifndef BOARD_H
#define BOARD_H
#include <stdint.h>

#define BOARD_HZ 7995392UL   /* MCLK and SMCLK: the DCO */

void board_init(void);                        /* the watchdog held, the clock, the inputs, the serial port */
uint16_t board_inputs(void);                  /* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7, now */
void board_putc(int c);                       /* a character sent */
void board_received(int c);                   /* a character received (shield.c: called by the UART's interrupt) */
#endif
