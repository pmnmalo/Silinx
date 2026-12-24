/* board.h: the board's side of the shield (board.c): its core's clock, its pins and its serial port */
#ifndef BOARD_H
#define BOARD_H
#include <stdint.h>

#define BOARD_HZ 48000000UL   /* the core's clock: its internal oscillator, the HOCO */

/* the outputs, port 1's in bits 0..15, port 4's in bits 16..31: the 74HC595s' and the board's own LED, L */
#define BOARD_SER   (1U << 3)   /* D10 */
#define BOARD_SRCLK (1U << 27)   /* D11 */
#define BOARD_RCLK  (1U << 26)   /* D12 */
#define BOARD_LED   (1U << 2)   /* D13 */

void board_init(void);                        /* the pins and the serial port */
uint32_t board_inputs(void);                  /* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7, now */
void board_putc(int c);                       /* a character sent */
void board_received(int c);                   /* a character received (shield.c: called by the UART's interrupt) */
#endif
