// pic: its program, its test's harness (traffic.c): edit the drawings, not this file.
// main() calls each drawing's <module>_init(), then each one's <module>_tick() every TICK_MS milliseconds, timed by
// Timer1 (XC16, the PIC24FJ1024GB610 of the Explorer 16/32).

#include <xc.h>

#pragma config JTAGEN = OFF   // the JTAG port off: RA0, RA1, RA4, RA5 free for the LEDs D3, D4, D7, D8 (#6027)

// ---- the drawings' functions (their files next to this one)
void traffic_init(void);
void traffic_tick(void);

#define FCY 2000000UL   // the instruction clock: the FRC (8 MHz) through its divider at reset, over 2
#define TICK_MS 10   // the tick's period

int main(void) {
  traffic_init();
  PR1 = 2499;   // FCY / 8 / 1000 * TICK_MS - 1
  TMR1 = 0;
  IFS0 &= ~(1u << 3);   // T1IF
  T1CON = 0x8010;   // TON, a 1:8 prescaler, Fcy
  for (;;) {
    ClrWdt();
    if (IFS0 & (1u << 3)) {
      IFS0 &= ~(1u << 3);
      traffic_tick();
    }
  }
}
