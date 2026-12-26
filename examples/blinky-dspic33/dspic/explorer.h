/* explorer.h: the Explorer 16/32's parts the examples use (its dsPIC33EP512MU810 at Fcy 3.685 MHz: its FRC,
 * 7.37 MHz, divided by 2): its LEDs D3..D10 (RA0..RA7), its buttons S3, S4, S5, S6, Timer1's 10 ms tick and its LCD (16 x 2) through
 * the PMP. */
#ifndef EXPLORER_H
#define EXPLORER_H
#include <stdint.h>

/* the buttons, as buttons() reports them: a bit each */
#define S3 0x0040   /* RD6 */
#define S6 0x0080   /* RD7 */
#define S4 0x2000   /* RD13 */
#define S5 0x0001   /* RA7, read where it is an input */

void explorer_init(uint16_t trisa);   /* the board's pins, Timer1 and the LCD; TRISA as given (0xff00: the LEDs outputs) */
void tick(void);                      /* until Timer1's next period ends (every 10 ms) */
uint16_t buttons(void);               /* the buttons pressed since the last call (a 1 a newly pressed button) */
uint16_t held(void);                  /* the buttons held at the last call */
void lcd_cmd(uint8_t c);              /* an instruction to the LCD */
void lcd_chr(char c);                 /* a character */
void lcd_str(const char *s);          /* a string */
void lcd_at(uint8_t row);             /* the cursor at a row's start (0, 1) */
void lcd_digits(uint16_t n, uint8_t width);   /* n in decimal, `width` digits, leading zeros */
void lcd_spaces(uint8_t n);
#endif
