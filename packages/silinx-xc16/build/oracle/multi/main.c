/* @silinx/xc16's oracle (#7812): three files (two C, one assembly) linked; the LEDs (RA0..RA7) show the counter's
   value with its bytes swapped, a step every 10 ms */
#include <xc.h>
#include "counter.h"

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

int main(void) {
  ANSA = 0;
  TRISA = 0xff00;
  PR1 = 2499;
  TMR1 = 0;
  T1CON = 0x8010;
  for (;;) {
    LATA = swap_bytes(counter_value()) & 0xff;
    while (!(IFS0 & (1u << T1IF_BIT))) { }
    IFS0 &= ~(1u << T1IF_BIT);
    counter_step();
  }
}
