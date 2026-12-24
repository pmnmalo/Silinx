/* picdem.c: the PICDEM 2 Plus's parts, for the examples' programs: its LCD on four data lines (RD0 to RD3 on its D4 to
 * D7, E on RA1, R/W on RA2, RS on RA3), its buttons, its potentiometer, its buzzer and a tick of 10 ms (Timer2). */
#include "picdem.h"

#define LCD_E  PORTAbits.RA1
#define LCD_RW PORTAbits.RA2
#define LCD_RS PORTAbits.RA3

/* four bits given to the LCD: it takes them as E falls */
static void lcd_nibble(uint8_t n) {
    PORTD = (PORTD & 0xf0) | n;
    LCD_E = 1;
    NOP();
    LCD_E = 0;
}

/* a byte, its high half first: a command (rs 0) or a character (rs 1); 40 us for the LCD to do it */
static void lcd_byte(uint8_t v, uint8_t rs) {
    LCD_RS = rs;
    lcd_nibble(v >> 4);
    lcd_nibble(v & 0x0f);
    __delay_us(50);
}

static void lcd_init(void) {
    __delay_ms(40);                /* its own start, after the power's */
    LCD_RS = 0;
    lcd_nibble(3); __delay_ms(5);  /* 8 bits three times, whatever it was in, then 4 */
    lcd_nibble(3); __delay_us(150);
    lcd_nibble(3); __delay_us(50);
    lcd_nibble(2); __delay_us(50);
    lcd_byte(0x28, 0);             /* 4 bits, two rows */
    lcd_byte(0x0c, 0);             /* on, no cursor */
    lcd_byte(0x06, 0);             /* to the right */
    lcd_byte(0x01, 0);             /* cleared: 1.6 ms */
    __delay_ms(2);
}

void lcd_at(uint8_t row) { lcd_byte(row ? 0xc0 : 0x80, 0); }
void lcd_chr(char c) { lcd_byte(c, 1); }
void lcd_str(const char *s) { while (*s) lcd_chr(*s++); }

void lcd_digits(uint16_t v, uint8_t n) {
    char text[5];
    for (uint8_t i = n; i > 0; i--) { text[i - 1] = '0' + (uint8_t)(v % 10); v /= 10; }
    for (uint8_t i = 0; i < n; i++) lcd_chr(text[i]);
}

void picdem_init(void) {
    PORTA = 0;
    PORTD = 0;
    ADCON1 = 0x0e;                 /* RA0 analog, the other pins digital; the result to the left */
    ADCON0 = 0x41;                 /* Fosc / 8, RA0 (R16), the converter on */
    TRISA = 0xf1;                  /* RA1 to RA3: the LCD's control lines */
    TRISD = 0xf0;                  /* RD0 to RD3: its data */
    lcd_init();
    TRISCbits.TRISC2 = 0;          /* the buzzer's */
    PR2 = 124;                     /* 125 x 16 us: 2 ms, the buzzer's 500 Hz */
    T2CON = 0x26;                  /* Timer2 on, 1:16; its flag each fifth time: 10 ms */
}

void tick(void) {
    while (!PIR1bits.TMR2IF) ;
    PIR1bits.TMR2IF = 0;
}

uint8_t buttons(void) {
    static uint8_t held, before;   /* those held; the pins' last reading */
    uint8_t now = 0, pressed = 0;
    if (!PORTAbits.RA4) now |= S2;
    if (!PORTBbits.RB0) now |= S3;
    if (now == before) {           /* the same twice, 10 ms apart: no bounce */
        pressed = now & ~held;
        held = now;
    }
    before = now;
    return pressed;
}

uint8_t knob(void) {
    ADCON0bits.GO = 1;             /* (sampled since the last one) */
    while (ADCON0bits.GO) ;
    return ADRESH;
}

void buzzer(uint8_t on) {
    CCPR1L = 62;                   /* on for half of the period */
    CCP1CON = on ? 0x0c : 0;       /* the PWM, or the pin at 0 */
    PORTCbits.RC2 = 0;
}
