/* The potentiometer's voltage on the PICDEM 2 Plus's LCD, its 4-bit bus written by hand */
#include <xc.h>
#pragma config FOSC = XT
#pragma config WDTE = OFF
#pragma config LVP = OFF
#define _XTAL_FREQ 4000000
#define LCD_E  PORTAbits.RA1
#define LCD_RW PORTAbits.RA2
#define LCD_RS PORTAbits.RA3

void lcd_nibble(unsigned char nib)
{
  PORTD = (PORTD & 0xF0) | nib;
  LCD_E = 1;
  __delay_us(1);
  LCD_E = 0;
  __delay_us(40);
}
void lcd_write(unsigned char value, unsigned char rs)
{
  LCD_RS = rs;
  lcd_nibble(value >> 4);
  lcd_nibble(value & 0x0F);
}
void lcd_cmd(unsigned char c) { lcd_write(c, 0); __delay_ms(2); }
void lcd_putc(char c) { lcd_write(c, 1); }
void lcd_puts(const char *s) { while (*s != '\0') { lcd_putc(*s); s++; } }
void lcd_goto(unsigned char line, unsigned char col) { lcd_cmd(0x80 | ((line == 2 ? 0x40 : 0x00) + col)); }
void lcd_init(void)
{
  int i;
  LCD_RW = 0; LCD_RS = 0;
  __delay_ms(15);
  for (i = 0; i < 3; i++) { lcd_nibble(0x03); __delay_ms(5); }
  lcd_nibble(0x02);
  lcd_cmd(0x28); lcd_cmd(0x0C); lcd_cmd(0x06); lcd_cmd(0x01);
}
void utoa10(unsigned int v, char *buf, unsigned char digits)
{
  buf[digits] = '\0';
  while (digits > 0) { buf[--digits] = v % 10 + '0'; v /= 10; }
}
unsigned int adc_read(unsigned char channel)
{
  ADCON0 = 0x41 | (channel << 3);
  __delay_us(20);
  ADCON0bits.GO_nDONE = 1;
  while (ADCON0bits.GO_nDONE);
  return ((unsigned int)ADRESH << 8) + ADRESL;
}
void main(void)
{
  char text[6];
  unsigned int raw; unsigned long mv;
  ADCON1 = 0x8E;
  TRISA = 0x01; TRISD = 0xF0;
  PORTD = 0;
  lcd_init();
  lcd_puts("R16:");
  while (1) {
    raw = adc_read(0);
    mv = (unsigned long)raw * 5000 / 1023;
    lcd_goto(1, 5);
    utoa10(raw, text, 4); lcd_puts(text);
    lcd_goto(2, 0);
    utoa10((unsigned int)(mv / 1000), text, 1); lcd_puts(text); lcd_putc('.');
    utoa10(mv % 1000, text, 3); lcd_puts(text); lcd_puts(" V");
    __delay_ms(100);
  }
}
