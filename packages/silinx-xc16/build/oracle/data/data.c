/* @silinx/xc16's oracle (#7812): the C data's initial values, which crt0 copies or zeroes (the linker's .dinit
   records): an initialised array, a structure, bytes, a zeroed array. The LEDs (RA0..RA7) step through them every 10 ms. */
#include <xc.h>
#include <stdint.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

struct step { uint8_t leds; uint8_t ticks; };
static struct step pattern[] = { { 0x81, 1 }, { 0x42, 2 }, { 0x24, 3 }, { 0x18, 4 }, { 0xff, 2 } };
static uint8_t bytes[7] = { 1, 2, 3, 5, 8, 13, 21 };
static uint16_t zeroed[9];
uint16_t step_count = 0;

int main(void) {
  unsigned int i, t;
  ANSA = 0;
  TRISA = 0xff00;
  PR1 = 2499;
  TMR1 = 0;
  T1CON = 0x8010;
  for (i = 0; i < 9; i++) zeroed[i] += i;
  for (;;) {
    for (i = 0; i < sizeof pattern / sizeof pattern[0]; i++) {
      LATA = pattern[i].leds;
      for (t = 0; t < pattern[i].ticks; t++) {
        while (!(IFS0 & (1u << T1IF_BIT))) { }
        IFS0 &= ~(1u << T1IF_BIT);
      }
    }
    LATA = bytes[step_count % 7] + zeroed[step_count % 9];
    step_count++;
    while (!(IFS0 & (1u << T1IF_BIT))) { }
    IFS0 &= ~(1u << T1IF_BIT);
  }
}
