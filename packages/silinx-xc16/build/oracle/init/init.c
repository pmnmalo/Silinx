/* @silinx/xc16's oracle (#7810): functions that run before main, XC16's priority(N) attribute (the linker's .dinit call
   records, which crt0 calls in their order with the data's records): one placed past the program memory's first 64K
   words (not at a multiple of 64K: its address's low word 0 would make its record the table's end, for XC16's crt0 as for
   Silinx's). They run before the C data's records (the linker puts theirs first), as with XC16's crt0: what they write is
   persistent (no record clears it), and an initialised variable they change gets its initial value after them. The
   LEDs (RA0..RA7) show what they wrote, in turn, every 10 ms: the calls' order, then their count and the value. */
#include <xc.h>
#include <stdint.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

uint8_t order[3] __attribute__((persistent));
uint8_t calls __attribute__((persistent));
uint16_t value = 0x1234;

void second(void) __attribute__((priority(200)));
void second(void) { order[calls++] = 0x22; value += 1; }

void third(void) __attribute__((priority(300), address(0x20100)));
void third(void) { order[calls++] = 0x33; value <<= 1; }

void first(void) __attribute__((priority(100)));
void first(void) { calls = 0; order[calls++] = 0x11; }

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
  for (;;) {
    for (i = 0; i < sizeof order; i++) show(order[i]);
    show(0x40 + calls);
    show((uint8_t)value);
    show((uint8_t)(value >> 8));
  }
}
