/* How many times the PICDEM 4 has started, kept in the PIC16F628A's data EEPROM and shown on its LEDs */
#include <xc.h>
#pragma config FOSC = INTOSCIO, WDTE = OFF, LVP = OFF, MCLRE = ON
#define COUNT_AT 0x10
#define MAGIC 0xA5
struct record { unsigned char mark; unsigned int starts; };

unsigned char ee_read(unsigned char address)
{
  EEADR = address;
  EECON1bits.RD = 1;
  return EEDATA;
}
void ee_write(unsigned char address, unsigned char data)
{
  unsigned char gie = INTCONbits.GIE;
  EEADR = address;
  EEDATA = data;
  EECON1bits.WREN = 1;
  INTCONbits.GIE = 0;
  EECON2 = 0x55;
  EECON2 = 0xAA;
  EECON1bits.WR = 1;
  while (EECON1bits.WR) continue;
  EECON1bits.WREN = 0;
  INTCONbits.GIE = gie;
}
void load(struct record *r)
{
  unsigned char *p = (unsigned char *)r, i;
  for (i = 0; i < sizeof(struct record); i++) p[i] = ee_read(COUNT_AT + i);
}
void save(const struct record *r)
{
  const unsigned char *p = (const unsigned char *)r;
  unsigned char i = 0;
  while (i < sizeof *r) { if (ee_read(COUNT_AT + i) != p[i]) ee_write(COUNT_AT + i, p[i]); ++i; }
}
void main(void)
{
  struct record r;
  CMCON = 0x07;
  TRISA = 0xF0; TRISB = 0x0F;
  load(&r);
  if (r.mark != MAGIC) { r.mark = MAGIC; r.starts = 0; }
  r.starts++;
  save(&r);
  PORTA = r.starts & 0x0F;
  PORTB = (r.starts & 0x0F0);
  while (1) { }
}
