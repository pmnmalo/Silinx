/* explorer.c: the Explorer 16/32's parts the examples use (explorer.h). */
#include <xc.h>
#include "explorer.h"

/* the LCD on the EPMP's chip select 1, at EDS 0x020000: RS 0 its instruction (and busy flag), RS 1 its data */
static __eds__ volatile uint8_t lcd[2] __attribute__((eds, address(0x20000), noload));
static uint16_t was;

static void busy(void) { while (lcd[0] & 0x80) ; }
void lcd_cmd(uint8_t c) { busy(); lcd[0] = c; }
void lcd_chr(char c) { busy(); lcd[1] = c; }
void lcd_str(const char *s) { while (*s) lcd_chr(*s++); }
void lcd_at(uint8_t row) { lcd_cmd(row ? 0xc0 : 0x80); }
void lcd_spaces(uint8_t n) { while (n--) lcd_chr(' '); }
void lcd_digits(uint16_t n, uint8_t width) {
    char d[5];
    for (uint8_t i = width; i--; n /= 10) d[i] = '0' + n % 10;
    for (uint8_t i = 0; i < width; i++) lcd_chr(d[i]);
}

void explorer_init(uint16_t trisa) {
    ANSA = 0;                  /* RA0..RA7 digital */
    ANSD = 0;                  /* RD6, RD7, RD13 (S3, S6, S4) digital */
    ANSBbits.ANSB15 = 0;       /* RB15 digital: PMA0, the LCD's RS */
    ANSEbits.ANSE4 = 0;        /* RE4 digital: the LCD's D4 */
    TRISA = trisa;
    PR1 = 19999;               /* 20000 cycles of Fcy 2 MHz: 10 ms */
    T1CON = 0x8000;            /* Timer1 on */
    PMCS1BS = 0x0200;          /* the LCD at EDS 0x020000 */
    PMCS1CF = 0x0700;          /* 8 bits; R/W on PMRD and E on PMWR, both active high */
    PMCS1MD = 0x00ff;          /* the longest waits */
    PMCON3 = 0xc000;           /* PMRD and PMWR the port's */
    PMCON4 = 0x0001;           /* PMA0 an address line */
    PMCON1 = 0x8300;           /* the EPMP on, master mode */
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
