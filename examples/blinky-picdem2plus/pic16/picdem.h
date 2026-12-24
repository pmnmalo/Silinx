/* picdem.h: the PICDEM 2 Plus's parts, for the examples' programs (picdem.c). */
#ifndef PICDEM_H
#define PICDEM_H
#include <xc.h>
#include <stdint.h>

#define _XTAL_FREQ 4000000UL   /* the board's oscillator (Y2): an instruction each microsecond */

/* the buttons, as buttons() says them (S1 is the reset) */
#define S2 1
#define S3 2

void picdem_init(void);        /* the ports, the LCD on, the tick started */
void tick(void);               /* waits for the next 10 ms */
uint8_t buttons(void);         /* those pressed since the last tick, each press once */
uint8_t knob(void);            /* the potentiometer R16: 0 to 255 */
void buzzer(uint8_t on);       /* the buzzer P1 */

void lcd_at(uint8_t row);      /* the next character: the row's first (0, 1) */
void lcd_chr(char c);
void lcd_str(const char *s);
void lcd_digits(uint16_t v, uint8_t n);   /* v in n decimal digits, zeros before */
#endif
