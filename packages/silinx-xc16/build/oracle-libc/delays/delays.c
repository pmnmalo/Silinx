/* @silinx/xc16's oracle (#5938): <libpic30.h>'s delays, as a program written for XC16 uses them: __delay32(cycles),
   __delay_ms and __delay_us (FCY defined first, the instruction clock: the FRC's 4 MHz / 2 with no configuration word).
   Each delay timed by Timer1 (1:1, the instruction clock: TMR1 before and after, the difference), written as text to
   out[] (at 0x1000), the cases separated by '|', then LATA 0xa5. Built by XC16 with its own libpic30 (-DXC16_LIBS) and
   by the package with Silinx's: the same text (build/oracle-libc.json). */
#define FCY 2000000UL
#include <xc.h>
#include <libpic30.h>
#include <stdio.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

char out[2048] __attribute__((address(0x1000)));
static char *p = out;

#define put(...) (p += sprintf(p, __VA_ARGS__), *p++ = '|', *p = 0)
/* the cycles a statement takes, Timer1's count around it, less an empty statement's */
#define TIMED(stmt) ({ unsigned t0 = TMR1; stmt; TMR1 - t0; })

static const unsigned long CYCLES[] = { 0, 1, 2, 5, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 100, 101, 1000, 1001, 4095, 65535, 50000 };

int main(void) {
  unsigned none, i;
  T1CON = 0;
  PR1 = 0xffff;
  TMR1 = 0;
  T1CON = 0x8000;
  none = TIMED(Nop());
  put("%u", none);
  for (i = 0; i < sizeof CYCLES / sizeof CYCLES[0]; i++) {
    volatile unsigned long n = CYCLES[i];
    unsigned long c = n;
    put("%lu %u", c, TIMED(__delay32(c)));
  }
  put("%u", TIMED(__delay32(7)));
  put("%u", TIMED(__delay32(3000)));
  put("%u", TIMED(__delay_us(1)));
  put("%u", TIMED(__delay_us(10)));
  put("%u", TIMED(__delay_us(250)));
  put("%u", TIMED(__delay_ms(1)));
  put("%u", TIMED(__delay_ms(25)));
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
