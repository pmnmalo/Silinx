/* A 4x4 keypad on PORTB: a row at 0 at a time, the columns read with the port's own pull-ups */
#include <xc.h>
#include <stdint.h>
#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, LVP = OFF
#define _XTAL_FREQ 4000000UL
#define ROWS 4
#define COLS 4
#define NO_KEY '\0'

const char keymap[ROWS][COLS] = {
  { '1', '2', '3', 'A' },
  { '4', '5', '6', 'B' },
  { '7', '8', '9', 'C' },
  { '*', '0', '#', 'D' }
};

char scan(void)
{
  uint8_t row, col;
  for (row = 0; row < ROWS; row++) {
    PORTB = ~(1 << row) & 0x0F;
    __delay_us(10);
    for (col = 0; col < COLS; col++)
      if (!(PORTB & (0x10 << col)))
        return keymap[row][col];
  }
  return NO_KEY;
}

char getkey(void)
{
  char k;
  do { k = scan(); } while (k == NO_KEY);
  __delay_ms(20);
  if (scan() != k) return NO_KEY;
  while (scan() != NO_KEY) ;
  return k;
}

void main(void)
{
  uint8_t n = 0;
  char keys[4];
  TRISB = 0xF0;
  TRISD = 0x00;
  PORTD = 0;
  OPTION_REGbits.nRBPU = 0;
  while (1) {
    char k = getkey();
    if (k == NO_KEY) continue;
    if (k == '*') { n = 0; PORTD = 0; continue; }
    if (n < 4) keys[n++] = k;
    PORTD = k;
    if (n == 4 && keys[0] == '1' && keys[1] == '9' && keys[2] == '0' && keys[3] == 'D') PORTD |= 0x80;
  }
}
