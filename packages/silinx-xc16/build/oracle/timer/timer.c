/* @silinx/xc16's oracle (#7812): Timer1's interrupt counts on the LEDs (RA0..RA7), one more every 10 ms; main waits.
   The vector table's entry is the handler's (_T1Interrupt), the others crt0's default. */
#include <xc.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

volatile unsigned int count;

void __attribute__((interrupt, no_auto_psv)) _T1Interrupt(void) {
  IFS0 &= ~(1u << T1IF_BIT);
  LATA = ++count & 0xff;
}

int main(void) {
  ANSA = 0;
  TRISA = 0xff00;
  LATA = 0;
  PR1 = 2499;                     /* 10 ms */
  TMR1 = 0;
  IPC0 = (IPC0 & ~(7u << 12)) | (4u << 12);   /* T1IP: priority 4 */
  IFS0 &= ~(1u << T1IF_BIT);
  IEC0 |= 1u << T1IE_BIT;
  T1CON = 0x8010;
  for (;;) Nop();
}
