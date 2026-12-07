/* @silinx/xc16's oracle (#7812): the arithmetic the PIC24 does inline (no runtime helper): 16-bit products, quotients
   and remainders (its div instructions), 32-bit sums, products and shifts, signed and unsigned. The LEDs (RA0..RA7)
   show each result's low byte in turn, a step every 10 ms. */
#include <xc.h>
#include <stdint.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

volatile int16_t a = -1234, b = 37;
volatile uint16_t u = 60000u, v = 7;
volatile int32_t l = 123456L, m = -789L;
volatile uint32_t ul = 0xDEADBEEFUL;
uint8_t results[12];

static void show(uint8_t x) {
  LATA = x;
  while (!(IFS0 & (1u << T1IF_BIT))) { }
  IFS0 &= ~(1u << T1IF_BIT);
}

int main(void) {
  unsigned int i;
  ANSA = 0;
  TRISA = 0xff00;
  PR1 = 2499;
  TMR1 = 0;
  T1CON = 0x8010;
  results[0] = (uint8_t)(a * b);
  results[1] = (uint8_t)(a / b);
  results[2] = (uint8_t)(a % b);
  results[3] = (uint8_t)(u / v);
  results[4] = (uint8_t)(u % v);
  results[5] = (uint8_t)(l + m);
  results[6] = (uint8_t)((l * m) >> 8);
  results[7] = (uint8_t)(ul >> 13);
  results[8] = (uint8_t)(ul * 3u >> 24);
  results[9] = (uint8_t)((int32_t)a * b >> 4);
  results[10] = (uint8_t)(-l >> 3);
  results[11] = (uint8_t)((uint32_t)u * v >> 16);
  for (;;) for (i = 0; i < sizeof results; i++) show(results[i]);
}
