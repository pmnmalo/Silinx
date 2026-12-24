/* shield.c: the shield's functions (shield.h) on an Arduino Uno R4 (board.c: its inputs, its UART): SysTick's
 * milliseconds, the two 74HC595s (SER, SRCLK and RCLK in board.h: U2's QA..QH LD0..LD7, U1's QA..QF the LCD's RS, E and
 * D4..D7), the buttons' presses, the LCD's HD44780 in 4-bit mode (its nibbles on E's falling edge), the text helpers. */
#include "ra4m1.h"
#include "shield.h"
#include "board.h"

static volatile uint32_t ms;

void SysTick_Handler(void) { ms++; }

uint32_t millis(void) { return ms; }

void sleep_ms(uint32_t n) {
  uint32_t start = ms;
  while (ms - start < n) __WFI();
}

/* a few microseconds, by the core's cycle counter (the LCD's command times) */
static void wait_us(uint32_t us) {
  uint32_t start = DWT->CYCCNT, n = us * (BOARD_HZ / 1000000);
  while (DWT->CYCCNT - start < n) { }
}

/* pins set to 1, or to 0: port 1's in bits 0..15, port 4's in bits 16..31 */
static void high(uint32_t pins) { R_PORT1->POSR = (uint16_t) pins; R_PORT4->POSR = (uint16_t) (pins >> 16); }
static void low(uint32_t pins) { R_PORT1->PORR = (uint16_t) pins; R_PORT4->PORR = (uint16_t) (pins >> 16); }

/* the 74HC595s' 16 outputs: U2's QA..QH (LD0..LD7) the high byte, U1's QA..QH the low one (RS, E, D4..D7), shifted in
 * LD7 first, latched on RCLK's rising edge */
static uint32_t outputs;

static void shift(void) {
  for (uint32_t bit = 0x8000; bit; bit >>= 1) {
    if (outputs & bit) high(BOARD_SER); else low(BOARD_SER);
    high(BOARD_SRCLK);
    low(BOARD_SRCLK);
  }
  high(BOARD_RCLK);
  low(BOARD_RCLK);
}

void own_led(int on) { if (on) high(BOARD_LED); else low(BOARD_LED); }

void leds(uint32_t v) {
  uint32_t was = outputs;
  outputs = (outputs & 0x00FF) | ((v & 0xFF) << 8);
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
static void nibble(uint32_t v, int rs) {
  outputs = (outputs & 0xFF00) | ((v & 15) << 2) | (rs ? 1 : 0);
  outputs |= 2;
  shift();
  outputs &= ~2UL;
  shift();
}

static void lcd_cmd(uint32_t c, int rs) {
  nibble(c >> 4, rs);
  nibble(c & 15, rs);
  wait_us(50);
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
  shift();
  CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;   /* the cycle counter on */
  DWT->CYCCNT = 0;
  DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;
  SysTick_Config(BOARD_HZ / 1000);                   /* an interrupt each millisecond */
  lcd_init();
}

void serial_write(const char *s) {
  while (*s) board_putc(*s++);
}

/* the characters received (by the UART's interrupt: none lost while the program sleeps), read in their order */
static volatile uint8_t rx[64];
static volatile uint32_t rx_in, rx_out;

void board_received(int c) {
  if (rx_in - rx_out < sizeof rx) rx[rx_in++ % sizeof rx] = (uint8_t) c;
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
