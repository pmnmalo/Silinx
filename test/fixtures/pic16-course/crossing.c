/* A pedestrian crossing on the PICDEM 4: a state machine, its times by Timer1's interrupt, S1 asks to cross */
#include <xc.h>
#pragma config FOSC = INTOSCIO, WDTE = OFF, LVP = OFF, MCLRE = ON
typedef enum { GREEN, YELLOW, RED, WALK, FLASH } state_t;
typedef struct { state_t next; unsigned char lights; unsigned int tenths; } step_t;
const step_t steps[5] = {
  { YELLOW, 0x91, 5 },
  { RED,    0x92, 3 },
  { WALK,   0x94, 2 },
  { FLASH,  0x64, 6 },
  { GREEN,  0x14, 4 }
};
volatile unsigned int tenths = 0;
void __interrupt() tick(void)
{
  if (TMR1IF) {
    TMR1IF = 0;
    TMR1H = (65536 - 50000) >> 8; TMR1L = (65536 - 50000) & 0xFF;
    static unsigned char half;
    if (half ^= 1) tenths++;
  }
}
static unsigned int elapsed(void) { unsigned int t; di(); t = tenths; ei(); return t; }
static void lights(unsigned char v) { PORTA = v & 0x0F; PORTB = v & 0xF0; }
void main(void)
{
  state_t state = GREEN;
  unsigned int since = 0;
  unsigned char asked = 0;
  CMCON = 7;
  TRISA = 0xF0; TRISB = 0x0F;
  T1CON = 0x01; TMR1IE = 1; PEIE = 1; GIE = 1;
  lights(steps[state].lights);
  while (1) {
    if (!PORTAbits.RA4) asked = 1;
    if (elapsed() - since < steps[state].tenths) continue;
    switch (state) {
      case GREEN: if (!asked) break; asked = 0; /* falls through */
      case YELLOW: case RED: case WALK: case FLASH:
        state = steps[state].next;
        since = elapsed();
        lights(steps[state].lights);
        break;
    }
  }
}
