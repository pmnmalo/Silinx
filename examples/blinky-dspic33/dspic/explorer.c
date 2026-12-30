/* explorer.c: the Explorer 16/32's parts the examples use (explorer.h). */
#include <xc.h>
#include "explorer.h"

static uint16_t was;

/* the LCD on the parallel master port: PMA0 its RS, 0 an instruction (and its busy flag), 1 a character */
static void ready(void) { while (PMMODEbits.BUSY) ; }   /* the port's last cycle ended */
static void busy(void) {                                /* the LCD's last instruction ended */
    PMADDR = 0;
    uint8_t flag;
    do {
        (void)PMDIN1;                                   /* a read starts a cycle and gives the last one's byte... */
        ready();
        flag = PMDIN1 & 0x80;                           /* ...so the flag is the second's */
        ready();
    } while (flag);
}
static void put(uint8_t rs, uint8_t c) { busy(); PMADDR = rs; PMDIN1 = c; ready(); }
void lcd_cmd(uint8_t c) { put(0, c); }
void lcd_chr(char c) { put(1, c); }
void lcd_str(const char *s) { while (*s) lcd_chr(*s++); }
void lcd_at(uint8_t row) { lcd_cmd(row ? 0xc0 : 0x80); }
void lcd_spaces(uint8_t n) { while (n--) lcd_chr(' '); }
void lcd_digits(uint16_t n, uint8_t width) {
    uint16_t unit = 1;                                  /* the first digit's: 1, 10, 100... */
    while (--width) unit *= 10;
    for (; unit; unit /= 10) lcd_chr('0' + n / unit % 10);
}

void explorer_init(uint16_t trisa) {
    ANSELA = 0;                /* RA6, RA7 digital */
    ANSELD = 0;                /* RD6, RD7 (S3, S6) digital */
    ANSELE = 0;                /* RE0..RE7 digital: the LCD's data */
    ANSELBbits.ANSB15 = 0;     /* RB15 digital: PMA0, the LCD's RS */
    TRISA = trisa;
    PR1 = 36849;               /* 36850 cycles of Fcy 3.685 MHz: 10 ms */
    T1CON = 0x8000;            /* Timer1 on */
    PMAEN = 0x0001;            /* PMA0 an address line */
    PMMODE = 0x03ff;           /* master mode 1 (the LCD's R/W and its E), 8 bits, the longest waits */
    PMCON = 0x8303;            /* the PMP on, R/W on PMRD and E on PMWR, both active high */
    lcd_cmd(0x38);             /* function set: 8 bits, 2 rows */
    lcd_cmd(0x0c);             /* display on */
    lcd_cmd(0x06);             /* entry mode: to the right */
    lcd_cmd(0x01);             /* clear */
}

void tick(void) {
    while (!IFS0bits.T1IF) ;
    IFS0bits.T1IF = 0;
}

uint16_t held(void) { return was; }

uint16_t buttons(void) {
    uint16_t pins = PORTD & ~S5;
    if (!TRISAbits.TRISA7 || PORTAbits.RA7) pins |= S5;   /* S5 read where RA7 is an input, else released */
    uint16_t now = ~pins & (S3 | S6 | S4 | S5);          /* a pressed button's pin at 0 */
    uint16_t pressed = now & ~was;
    was = now;
    return pressed;
}
