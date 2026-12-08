/* lcd_uart.c: the Explorer 16/32's firmware of the uart-fpga-pic24 example (a PIC24FJ1024GB610, Fcy 2 MHz: its FRC
 * divided; the watchdog off), in C, built by XC16. UART2 at 9600 baud, 8N1, on the USB-UART's pins through PPS (U2RX on
 * RP10, RF4; U2TX on RP17, RF5), linked to the FPGA: it writes "PIC24 + FPGA" on the LCD's first row, sends
 * "Hi from PIC24!" CR LF to the FPGA, then shows each byte it receives (the FPGA echoes each one back; its BTN0 sends
 * "Hello from Silinx!") on the LCD's second row, a LF starting the row again, and the last one on its LEDs D3..D10
 * (RA0..RA7). */
#include <xc.h>
#include "explorer.h"

#pragma config FWDTEN = OFF   /* the watchdog off */
#pragma config JTAGEN = OFF   /* the JTAG port off: RA0, RA1, RA4 and RA5 the LEDs D3, D4, D7, D8 */

static uint8_t lf;            /* a LF received: the row started again at the next character */

/* each byte received: on the LEDs, then on the LCD's second row (CR ignored; after a LF the row is cleared and started
 * again at the next line's first character); OERR cleared (a byte lost: the receiver on again) */
static void serve(void) {
    for (;;) {
        U2STAbits.OERR = 0;
        if (!U2STAbits.URXDA) return;          /* nothing received */
        uint8_t c = U2RXREG;
        LATA = c;                              /* the LEDs */
        if (c == '\n') { lf = 1; continue; }
        if (c == '\r') continue;
        if (lf) {
            lf = 0;
            lcd_at(1);
            lcd_spaces(16);
            lcd_at(1);
        }
        lcd_chr(c);
    }
}

/* a byte sent to the FPGA, once UART2's transmit buffer has room, then what was received served (UART2 holds 4 bytes
 * received: more would be lost) */
static void say(char c) {
    while (U2STAbits.UTXBF) ;
    U2TXREG = c;
    serve();
}

int main(void) {
    /* UART2 first, its TX idle high while the LCD is set up (a receiver sees the line idle before the first start bit):
     * its pins through PPS, 9600 baud (U2BRG 12: 2 MHz / (16 x 13) = 9615), on, its receiver and transmitter on */
    RPINR19 = 0x3f0a;         /* U2RX on RP10 (RF4) */
    RPOR8 = 0x0500;           /* U2TX (5) on RP17 (RF5) */
    U2BRG = 12;
    U2MODE = 0x8000;          /* UARTEN */
    U2STA = 0x1400;           /* URXEN, UTXEN */
    explorer_init(0xff00);    /* RA0..RA7 outputs: the LEDs; the LCD */
    lcd_str("PIC24 + FPGA");
    lcd_at(1);
    for (const char *s = "Hi from PIC24!\r\n"; *s; s++) say(*s);
    for (;;) serve();
}
