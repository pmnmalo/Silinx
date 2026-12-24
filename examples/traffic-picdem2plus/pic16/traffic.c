/* traffic.c: the traffic example (the FPGA's: a pedestrian crossing) on the PICDEM 2 Plus, in C (its PIC16F877A at 4 MHz).
 * The cars have green until a pedestrian presses S2; then (after at least 5 s of green) yellow 2 s, all red 1 s, the
 * pedestrians' green 5 s, their green blinking 3 s (the seconds left to cross on the LCD, 8 to 1), all red 1 s, and the
 * cars' green again.
 *   D5 / D4 / D3 : the cars' red / yellow / green (the FPGA's LD7 / LD6 / LD5)
 *   D2           : the pedestrians' green, off their red (LD0)
 *   LCD          : the phase on its first row; the seconds left to cross on its second
 *   S2           : "press to cross" (BTN0): remembered until the pedestrians get their green
 *   R16          : the light of the day: in its first eighth, night: the cars' yellow flashes, D2 is off (SW1)
 *   S1           : reset (SW0)
 * S3 is not used: its pin (RB0) is D2's. */
#include "picdem.h"

#pragma config FOSC = XT, WDTE = OFF, PWRTE = ON, BOREN = ON
#pragma config LVP = OFF       /* no low-voltage programming: RB3 free for the LED D5 */

enum phase { CARS, CARS_YELLOW, ALL_RED, WALK, WALK_END, ALL_RED_2, NIGHT };

/* the lamps, on RB0 to RB3 */
#define WALK_GREEN 1
#define GREEN 2
#define YELLOW 4
#define RED 8

/* each phase: its name on the LCD, its length in ticks of 10 ms (0: none, NIGHT's), its lamps */
static const struct { char name[17]; uint16_t length; uint8_t lamps; } PHASES[] = {
    { "Cars: green     ", 500, GREEN },              /* at least 5 s */
    { "Cars: yellow    ", 200, YELLOW },
    { "All red         ", 100, RED },
    { "Walk            ", 500, RED | WALK_GREEN },
    { "Walk: hurry     ", 300, RED | WALK_GREEN },   /* their green blinking */
    { "All red         ", 100, RED },
    { "Night           ", 0, YELLOW },               /* the cars' yellow flashing */
};

static uint8_t phase;
static uint16_t count;         /* the ticks of this phase */
static uint8_t request;        /* a pedestrian's, until WALK */
static uint8_t shown;          /* the seconds left shown (99: none yet) */

/* the phase `p` started (its count 0), its name on the first row */
static void enter(uint8_t p) {
    phase = p;
    count = 0;
    shown = 99;
    lcd_at(0);
    lcd_str(PHASES[p].name);
}

/* the seconds left to cross on the second row (WALK: 8 to 4, WALK_END: 3 to 1; blank otherwise), when they change */
static void left(void) {
    uint8_t s = 0;
    if (phase == WALK) s = 8 - (uint8_t)(count / 100);
    if (phase == WALK_END) s = 3 - (uint8_t)(count / 100);
    if (s == shown) return;
    shown = s;
    lcd_at(1);
    if (!s) { lcd_str("                "); return; }
    lcd_str("Cross: ");
    lcd_digits(s, 1);
    lcd_str(" s      ");
}

void main(void) {
    PORTB = 0;
    TRISB = 0xf0;                  /* RB0 to RB3 outputs: the LEDs */
    picdem_init();
    enter(CARS);
    for (;;) {
        tick();
        if (buttons() & S2) request = 1;
        uint8_t dark = knob() < 32;
        if (dark && phase != NIGHT) enter(NIGHT);
        if (!dark && phase == NIGHT) enter(CARS);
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
        PORTB = lamps;
        left();
    }
}
