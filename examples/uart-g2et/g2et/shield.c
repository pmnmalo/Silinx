/* shield.c: the shield's functions (shield.h) on an MSP430 LaunchPad (board.c: its clock, its inputs, its UART):
 * Timer0_A's milliseconds, the two 74HC595s (SER on P2.0, SRCLK on P2.1, RCLK on P2.2: U2's QA..QH LD0..LD7, U1's
 * QA..QF the LCD's RS, E and D4..D7), the buttons' presses, the LCD's HD44780 in 4-bit mode (its nibbles on E's falling
 * edge), the text helpers. */
#include <msp430.h>
#include "shield.h"
#include "board.h"

#define SER BIT0
#define SRCLK BIT1
#define RCLK BIT2

static volatile uint32_t ms;

/* each millisecond: counted, the CPU woken */
void __attribute__((interrupt(TIMER0_A0_VECTOR))) tick(void) {
  ms++;
  __bic_SR_register_on_exit(LPM0_bits);
}

/* (a 32-bit count the interrupt changes: read with it held off, two words) */
uint32_t millis(void) {
  __disable_interrupt();
  uint32_t v = ms;
  __enable_interrupt();
  return v;
}

void sleep_ms(uint32_t n) {
  uint32_t start = millis();
  while (millis() - start < n) __bis_SR_register(LPM0_bits | GIE);
}

/* the 74HC595s' 16 outputs: U2's QA..QH (LD0..LD7) the high byte, U1's QA..QH the low one (RS, E, D4..D7), shifted in
 * LD7 first, latched on RCLK's rising edge */
static uint16_t outputs;
/* SRCLK's level between two shifts: the G2ET's D3 red is on its pin (a rising edge after RCLK's shifts the registers, not
 * their outputs; the next shift writes all 16) */
static uint8_t idle;

static void shift(void) {
  P2OUT &= ~SRCLK;
  for (uint16_t bit = 0x8000; bit; bit >>= 1) {
    if (outputs & bit) P2OUT |= SER; else P2OUT &= ~SER;
    P2OUT |= SRCLK;
    P2OUT &= ~SRCLK;
  }
  P2OUT |= RCLK;
  P2OUT &= ~RCLK;
  P2OUT |= idle;
}

void own_led(int on) {
  idle = on ? SRCLK : 0;
  if (on) P2OUT |= SRCLK; else P2OUT &= ~SRCLK;
}

void leds(uint32_t v) {
  uint16_t was = outputs;
  outputs = (outputs & 0x00FF) | (uint16_t) ((v & 0xFF) << 8);
  if (outputs != was) shift();
}

static uint32_t held;

uint32_t pressed(void) {
  uint32_t now = board_inputs() & 15, fresh = now & ~held;
  held = now;
  return fresh;
}

int sw(int i) { return (board_inputs() >> (4 + i)) & 1; }

/* a nibble on D4..D7 with RS, written on E's falling edge */
static void nibble(uint16_t v, int rs) {
  outputs = (outputs & 0xFF00) | (uint16_t) ((v & 15) << 2) | (rs ? 1 : 0);
  outputs |= 2;
  shift();
  outputs &= ~2;
  shift();
}

static void lcd_cmd(uint16_t c, int rs) {
  nibble(c >> 4, rs);
  nibble(c & 15, rs);
  __delay_cycles(50 * (BOARD_HZ / 1000000));   /* 50 us: a command's time */
}

static char shown[2][17];

static void lcd_init(void) {
  static const uint8_t wake[] = { 3, 3, 3, 2 }, setup[] = { 0x28, 0x0C, 0x06, 0x01 };
  for (int i = 0; i < 4; i++) { nibble(wake[i], 0); sleep_ms(5); }
  for (int i = 0; i < 4; i++) lcd_cmd(setup[i], 0);
  sleep_ms(2);
}

void lcd_row(int row, const char *s) {
  char t[17];
  int i = 0;
  for (; i < 16 && s[i]; i++) t[i] = s[i];
  for (; i < 16; i++) t[i] = ' ';
  t[16] = 0;
  for (i = 0; i < 16 && t[i] == shown[row][i]; i++) { }
  if (i == 16) return;
  for (i = 0; i < 17; i++) shown[row][i] = t[i];
  lcd_cmd(0x80 | (0x40 * row), 0);
  for (i = 0; i < 16; i++) lcd_cmd((uint8_t) t[i], 1);
}

void shield_init(void) {
  board_init();
  P2OUT &= ~(SER | SRCLK | RCLK);
  P2DIR |= SER | SRCLK | RCLK;
  shift();
  TA0CCR0 = BOARD_HZ / 1000 - 1;      /* an interrupt each millisecond */
  TA0CCTL0 = CCIE;
  TA0CTL = TASSEL_2 | MC_1 | TACLR;    /* SMCLK, up to TA0CCR0 */
  __enable_interrupt();
  lcd_init();
}

void serial_write(const char *s) {
  while (*s) board_putc(*s++);
}

/* the characters received (by the UART's interrupt: none lost while the program sleeps), read in their order */
static volatile uint8_t rx[16];
static volatile uint16_t rx_in, rx_out;

void board_received(int c) {
  if ((uint16_t) (rx_in - rx_out) < sizeof rx) rx[rx_in++ % sizeof rx] = (uint8_t) c;
}

int serial_read(void) { return rx_out == rx_in ? -1 : rx[rx_out++ % sizeof rx]; }

char *put_str(char *p, const char *s) {
  while (*s) *p++ = *s++;
  *p = 0;
  return p;
}

static char *put_digits(char *p, uint32_t v, int digits, uint32_t base) {
  char t[10];
  int n = 0;
  do { t[n++] = "0123456789ABCDEF"[v % base]; v /= base; } while (v && n < 10);
  while (n < digits && n < 10) t[n++] = '0';
  while (n) *p++ = t[--n];
  *p = 0;
  return p;
}

char *put_dec(char *p, uint32_t v, int digits) { return put_digits(p, v, digits, 10); }
char *put_hex(char *p, uint32_t v, int digits) { return put_digits(p, v, digits, 16); }
