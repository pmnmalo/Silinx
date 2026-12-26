/* traffic.c: the traffic example (the FPGA's: a pedestrian crossing) on the Explorer 16/32, in C (its dsPIC33EP512MU810
 * at Fcy 3.685 MHz: its FRC, 7.37 MHz, divided by 2; the watchdog off), built by XC16.
 * The cars have green until a pedestrian presses S3; then (after at least 5 s of green) yellow 2 s, all red 1 s, the
 * pedestrians' green 5 s, their green blinking 3 s (the seconds left to cross on the LCD, 8 to 1), all red 1 s, and the
 * cars' green again.
 *   D10 / D9 / D8 : the cars' red / yellow / green (the FPGA's LD7 / LD6 / LD5)
 *   D4 / D3       : the pedestrians' red / green (LD1 / LD0)
 *   LCD           : the phase on its first row; the seconds left to cross on its second
 *   S3            : "press to cross" (BTN0): remembered until the pedestrians get their green
 *   S6            : night mode on and off (SW1): the cars' yellow flashes, the pedestrians' lamps are off
 *   MCLR          : reset (SW0)
 * The phases, as the FPGA's state diagram's. */
#include <xc.h>
#include "explorer.h"

#pragma config FNOSC = FRC    /* its own oscillator, 7.37 MHz */
#pragma config FWDTEN = OFF   /* the watchdog off */
#pragma config JTAGEN = OFF   /* the JTAG port off: RA0, RA1, RA4 and RA5 the LEDs D3, D4, D7, D8 */

enum phase { CARS, CARS_YELLOW, ALL_RED, WALK, WALK_END, ALL_RED_2, NIGHT };

/* each phase: its name on the LCD, its length in ticks of 10 ms (0: none, NIGHT's), its lamps (LATA: D3 bit 0..D10 bit 7) */
static const struct { const char *name; uint16_t length; uint8_t lamps; } PHASES[] = {
    [CARS]        = { "Cars: green     ", 500, 0x22 },   /* at least 5 s: the cars' green, the pedestrians' red */
    [CARS_YELLOW] = { "Cars: yellow    ", 200, 0x42 },
    [ALL_RED]     = { "All red         ", 100, 0x82 },
    [WALK]        = { "Walk            ", 500, 0x81 },   /* the cars' red, the pedestrians' green */
    [WALK_END]    = { "Walk: hurry     ", 300, 0x81 },   /* their green blinking */
    [ALL_RED_2]   = { "All red         ", 100, 0x82 },
    [NIGHT]       = { "Night           ", 0, 0x40 },     /* the cars' yellow flashing, the pedestrians' lamps off */
};

static enum phase phase;
static uint16_t count;        /* the ticks of this phase */
static uint8_t request;       /* a pedestrian's, until WALK */
static uint8_t shown;         /* the seconds left shown (99: none yet) */

/* the phase `p` started (its count 0), its name on the first row */
static void enter(enum phase p) {
    phase = p;
    count = 0;
    shown = 99;
    lcd_at(0);
    lcd_str(PHASES[p].name);
}

/* the seconds left to cross on the second row (WALK: 8 to 4, WALK_END: 3 to 1; blank otherwise), when they change */
static void left(void) {
    uint8_t s = phase == WALK ? 8 - count / 100 : phase == WALK_END ? 3 - count / 100 : 0;
    if (s == shown) return;
    shown = s;
    lcd_at(1);
    if (!s) { lcd_spaces(16); return; }
    lcd_str("Cross: ");
    lcd_digits(s, 1);
    lcd_str(" s      ");
}

int main(void) {
    explorer_init(0xff00);    /* RA0..RA7 outputs: the LEDs */
    enter(CARS);
    for (;;) {
        tick();
        uint16_t b = buttons();
        if (b & S3) request = 1;
        if (b & S6) enter(phase == NIGHT ? CARS : NIGHT);   /* night mode on or off */
        uint16_t length = PHASES[phase].length;
        if (++count >= length && length) {                 /* its time over */
            if (phase == CARS) count = length;             /* CARS waits for a request (its count kept at its length) */
            if (phase != CARS || request) {
                enum phase next = phase == ALL_RED_2 ? CARS : phase + 1;
                if (next == WALK) request = 0;             /* the request served */
                enter(next);
            }
        }
        uint8_t off = (count / 25) & 1;                    /* the second and fourth quarter of each second: blinking off */
        uint8_t lamps = PHASES[phase].lamps;
        if (off && phase == WALK_END) lamps = 0x80;
        if (off && phase == NIGHT) lamps = 0;
        LATA = lamps;
        left();
    }
}
