/* Four 7-segment digits multiplexed by Timer0's interrupt: segments on PORTD, digits on RC0 to RC3; a counter to 9999 */
#include <xc.h>
#pragma config FOSC = XT, WDTE = OFF, LVP = OFF
typedef unsigned char byte;
const byte segments[10] = { 0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F };
volatile byte digits[4];
volatile byte ticks = 0;
volatile __bit second;

void __interrupt() isr(void)
{
  static byte current = 0;
  if (INTCONbits.TMR0IF && INTCONbits.TMR0IE) {
    INTCONbits.TMR0IF = 0;
    TMR0 += 6;
    PORTC &= 0xF0;
    PORTD = segments[digits[current]];
    PORTC |= (byte)(1 << current);
    if (++current >= 4) current = 0;
    if (++ticks == 25) { ticks = 0; second = 1; }
  }
}
void show(unsigned int n)
{
  byte i;
  for (i = 0; i < 4; i++) { digits[i] = n % 10; n = n / 10; }
}
void main(void)
{
  unsigned int count = 9995;
  TRISC = 0xF0; TRISD = 0; PORTC = 0;
  OPTION_REG = 0b10000001;
  show(count);
  TMR0IF = 0; TMR0IE = 1;
  ei();
  for (;;) {
    if (second) {
      second = 0;
      count = (count == 9999) ? 0 : count + 1;
      show(count);
    }
  }
}
