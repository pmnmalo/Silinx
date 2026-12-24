/* traffic.c: the traffic example (the FPGA's: a pedestrian crossing) on the PICDEM 4, in C (its PIC16F628A at 4 MHz, its own
 * oscillator).
 * The cars have green until a pedestrian presses S1; then (after at least 5 s of green) yellow 2 s, all red 1 s, the
 * pedestrians' green 5 s, their green blinking 3 s, all red 1 s, and the cars' green again.
 *   D12 / D10 / D8 : the cars' red / yellow / green (the FPGA's LD7 / LD6 / LD5)
 *   D14            : the pedestrians' green, off their red (LD0)
 *   S1             : "press to cross" (BTN0): remembered until the pedestrians get their green
 *   S3             : night mode on and off (SW1): the cars' yellow flashes, D14 is off
 *   S2             : reset (SW0) */
#include "picdem.h"

#pragma config FOSC = INTOSCIO, WDTE = OFF, PWRTE = ON, BOREN = ON   /* the device's own oscillator */
#pragma config LVP = OFF       /* no low-voltage programming: RB4 free for the LED D8 */

enum phase { CARS, CARS_YELLOW, ALL_RED, WALK, WALK_END, ALL_RED_2, NIGHT };

/* the lamps, as leds() has them */
#define GREEN 1
#define YELLOW 2
#define RED 4
#define WALK_GREEN 8

/* each phase: its length in ticks of 10 ms (0: none, NIGHT's), its lamps */
static const struct { uint16_t length; uint8_t lamps; } PHASES[] = {
    { 500, GREEN },                /* at least 5 s */
    { 200, YELLOW },
    { 100, RED },
    { 500, RED | WALK_GREEN },
    { 300, RED | WALK_GREEN },     /* their green blinking */
    { 100, RED },
    { 0, YELLOW },                 /* the cars' yellow flashing */
};

static uint8_t phase;
static uint16_t count;         /* the ticks of this phase */
static uint8_t request;        /* a pedestrian's, until WALK */

/* the phase `p` started */
static void enter(uint8_t p) {
    phase = p;
    count = 0;
}

void main(void) {
    picdem_init();
    for (;;) {
        tick();
        uint8_t b = buttons();
        if (b & S1) request = 1;
        if (b & S3) enter(phase == NIGHT ? CARS : NIGHT);   /* night mode on or off */
        uint16_t length = PHASES[phase].length;
        if (++count >= length && length) {             /* its time over */
            if (phase == CARS) count = length;         /* CARS waits for a request (its count kept at its length) */
            if (phase != CARS || request) {
                uint8_t next = phase == ALL_RED_2 ? CARS : phase + 1;
                if (next == WALK) request = 0;         /* the request served */
                enter(next);
            }
        }
        if (phase == NIGHT && count == 100) count = 0;
        uint8_t off = (count / 25) & 1;                /* the second and fourth quarter of each second: blinking off */
        uint8_t lamps = PHASES[phase].lamps;
        if (off && phase == WALK_END) lamps = RED;
        if (off && phase == NIGHT) lamps = 0;
        leds(lamps);
    }
}
