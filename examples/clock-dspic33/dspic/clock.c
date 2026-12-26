/* clock.c: the clock example (the FPGA's: a digital clock set with the buttons) on the Explorer 16/32, in C (its
 * dsPIC33EP512MU810 at Fcy 3.685 MHz: its FRC, 7.37 MHz, divided by 2; the watchdog off), built by XC16.
 *   LCD     : hours and minutes, HH:MM (the colon blinks every second), on its first row; what it shows on its second
 *   S3      : hours + 1  (the FPGA's BTN3)
 *   S4      : minutes + 1  (BTN2)
 *   S6      : seconds to 0 (press it when the minute changes on another clock: synchronised)  (BTN1)
 *   S5      : minutes and seconds (MM:SS) instead of hours and minutes, and back  (BTN0)
 *   D3..D8  : the seconds, in binary; D9 blinks with the seconds (the FPGA's LD5..LD0 and LD7)
 *   MCLR    : reset (00:00) (SW0)
 * 24-hour only: the FPGA's 12-hour switch (SW1) is not here, the Explorer has no switches. S5's pin is D10's too (RA7):
 * an input here, so D10 is not used. */
#include <xc.h>
#include "explorer.h"

#pragma config FNOSC = FRC    /* its own oscillator, 7.37 MHz */
#pragma config FWDTEN = OFF   /* the watchdog off */
#pragma config JTAGEN = OFF   /* the JTAG port off: RA0, RA1, RA4 and RA5 the LEDs D3, D4, D7, D8 */

static uint8_t seconds, minutes, hours;
static uint8_t mmss;          /* shown: 0 HH:MM, 1 MM:SS */
static uint8_t ticks;         /* the ticks of this second, 0 to 99 */

/* the hours + 1: 23, then 00 */
static void hour(void) {
    if (++hours == 24) hours = 0;
}

/* the time on the first row (HH:MM or MM:SS, its colon lit in each second's first half), what it is on the second; the
 * seconds on the LEDs */
static void show(void) {
    lcd_at(0);
    lcd_spaces(5);
    lcd_digits(mmss ? minutes : hours, 2);
    lcd_chr(ticks < 50 ? ':' : ' ');
    lcd_digits(mmss ? seconds : minutes, 2);
    lcd_spaces(6);
    lcd_at(1);
    lcd_str(mmss ? "Minutes:seconds " : " Hours:minutes  ");
    LATA = seconds | (ticks < 50 ? 0x40 : 0);   /* D3..D8: the seconds; D9: each second's first half */
}

int main(void) {
    explorer_init(0xff80);    /* RA0..RA6 outputs (D3..D9), RA7 an input (S5) */
    show();
    for (;;) {
        tick();
        uint16_t b = buttons();
        if (b & S3) hour();
        if ((b & S4) && ++minutes == 60) minutes = 0;   /* the hours as they are */
        if (b & S6) { seconds = 0; ticks = 0; }
        if (b & S5) mmss ^= 1;
        if (++ticks == 100) {                           /* a second */
            ticks = 0;
            if (++seconds == 60) {                      /* a minute */
                seconds = 0;
                if (++minutes == 60) { minutes = 0; hour(); }
            }
        }
        show();
    }
}
