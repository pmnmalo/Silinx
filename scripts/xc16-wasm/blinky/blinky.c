/* #5491: a blinky for the Explorer 16/32 on Silinx's own header, crt0 and linker script (no Microchip file): the LEDs
   D3..D10 (RA0..RA7) a light going round, a step every 100 ms, timed by Timer1 (Fcy 2 MHz: the FRC divided). */
#include "silinx-p24FJ1024GB610.h"

/* the configuration words: the watchdog off, the JTAG port off (RA0, RA1, RA4, RA5 the LEDs) */
__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

static unsigned char light = 1;   /* initialised data: crt0 copies it (.dinit) */
unsigned int ticks;               /* zeroed (.bss) */

int main(void) {
  ANSA = 0;
  TRISA = 0xff00;                 /* RA0..RA7 outputs */
  LATA = light;
  PR1 = 2499;                     /* 10 ms: 2 MHz / 8 / 100 - 1 */
  TMR1 = 0;
  T1CON = 0x8010;                 /* on, 1:8 */
  for (;;) {
    if (IFS0 & (1u << T1IF_BIT)) {
      IFS0 &= ~(1u << T1IF_BIT);
      if (++ticks == 10) {
        ticks = 0;
        light = (unsigned char)((light << 1) | (light >> 7));
        LATA = light;
      }
    }
  }
}
