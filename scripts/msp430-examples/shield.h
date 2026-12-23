/* shield.h: the shield of the MSP430 examples (bench/bench.circ.json): LD0..LD7 (lit by a 1) and the LCD 16x2 (an
 * HD44780, 4-bit, written only) on two 74HC595s in a chain, BTN0..BTN3 (1 while pressed: pull-downs on the shield),
 * SW0..SW3 (1 when on), all eight pulled down by the chip too (off with no shield), and the LaunchPad's USB serial port
 * (its eZ-FET's backchannel UART). Its pins and peripherals
 * are the board's, in shield.c and board.c; the examples' main.c is the STM32 boards' own. Time is Timer0_A's
 * milliseconds, the CPU asleep (LPM0) between them. */
#ifndef SHIELD_H
#define SHIELD_H
#include <stdint.h>

void shield_init(void);              /* the clock, the pins, Timer0_A, the LCD, the serial port at 9600 8N1 */
uint32_t millis(void);               /* the milliseconds since shield_init */
void sleep_ms(uint32_t ms);          /* asleep until then (LPM0: Timer0_A wakes the CPU each millisecond) */
void leds(uint32_t v);               /* LD0..LD7: bit i lights LDi */
void own_led(int on);                /* the G2ET's D3 red, on it: seen with no shield (the FR2433: none, its LEDs' pins BTN0's and BTN1's) */
int sw(int i);                       /* SW0..SW3: 1 when on */
uint32_t pressed(void);              /* BTN0..BTN3 pressed since the last call: bit i BTNi's */
void lcd_row(int row, const char *s);/* a row of the LCD (16 characters, padded), rewritten when its text changes */
int serial_read(void);               /* a character received, or -1 */
void serial_write(const char *s);    /* the text sent */

/* the text helpers (no C library: each writes at `p` and returns its end) */
char *put_str(char *p, const char *s);
char *put_dec(char *p, uint32_t v, int digits);   /* v in decimal, `digits` wide with leading zeros (0: as long as it is) */
char *put_hex(char *p, uint32_t v, int digits);   /* v in hexadecimal, upper case, `digits` wide */
#endif
