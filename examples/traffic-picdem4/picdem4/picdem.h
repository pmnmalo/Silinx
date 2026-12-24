/* picdem.h: the PICDEM 4's parts, for the examples' programs (picdem.c). */
#ifndef PICDEM_H
#define PICDEM_H
#include <xc.h>
#include <stdint.h>

/* the buttons, as buttons() says them (S2 is the reset) */
#define S1 1
#define S3 2

void picdem_init(void);        /* the LEDs' pins, the tick started */
void tick(void);               /* waits for the next 10 ms */
uint8_t buttons(void);         /* those pressed since the last tick, each press once */
void leds(uint8_t v);          /* D8, D10, D12, D14: v's bits 0 to 3 */
#endif
