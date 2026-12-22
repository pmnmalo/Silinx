// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The files of a C program of the Raspberry Pi Pico (#9231) that Silinx writes in its build (silinx/): rp2040.h, the
// RP2040's registers (its datasheet's names and addresses: the blocks' bases, the registers a program and Silinx's
// library use, their bits), and Silinx's small library, pico.h and pico.c: GPIO, the timer, the UARTs, stdio on UART0,
// by the Pico SDK's names (gpio_put, sleep_ms, uart_puts, stdio_init_all…) so that a course's program reads as the
// SDK's, written by Silinx (none of the SDK's code). Built by clang with picolibc (its stdin, stdout and stderr on
// stdio's UART) or by gcc with newlib (its _write and _read). Isomorphic ES module, no DOM, no imports.

/** rp2040.h: the registers, as `REG(address)` (a volatile 32-bit word) and their bits. */
export const RP2040_H = String.raw`/* Silinx: the RP2040's registers (#9231), by the datasheet's names. Copyright 2026 Pedro Maló, AGPL-3.0-only
 * (Silinx's own). */
#ifndef SILINX_RP2040_H
#define SILINX_RP2040_H
#include <stdint.h>

#define REG(a) (*(volatile uint32_t *) (a))
/* each block's atomic aliases (2.1.2): a write to +0x1000 XORs, +0x2000 sets, +0x3000 clears the bits written */
#define REG_XOR(a) REG((a) + 0x1000u)
#define REG_SET(a) REG((a) + 0x2000u)
#define REG_CLR(a) REG((a) + 0x3000u)

#define XIP_BASE         0x10000000u
#define SRAM_BASE        0x20000000u
#define SYSINFO_BASE     0x40000000u
#define CLOCKS_BASE      0x40008000u
#define RESETS_BASE      0x4000c000u
#define IO_BANK0_BASE    0x40014000u
#define PADS_BANK0_BASE  0x4001c000u
#define XOSC_BASE        0x40024000u
#define PLL_SYS_BASE     0x40028000u
#define UART0_BASE       0x40034000u
#define UART1_BASE       0x40038000u
#define TIMER_BASE       0x40054000u
#define WATCHDOG_BASE    0x40058000u
#define SIO_BASE         0xd0000000u
#define PPB_BASE         0xe0000000u

/* RESETS: a block held in reset while its bit is 1 */
#define RESETS_RESET       REG(RESETS_BASE + 0x0)
#define RESETS_RESET_DONE  REG(RESETS_BASE + 0x8)
#define RESETS_IO_BANK0    (1u << 5)
#define RESETS_PADS_BANK0  (1u << 8)
#define RESETS_PLL_SYS     (1u << 12)
#define RESETS_TIMER       (1u << 21)
#define RESETS_UART0       (1u << 22)
#define RESETS_UART1       (1u << 23)

/* XOSC: the crystal's oscillator, 12 MHz on the Pico */
#define XOSC_CTRL     REG(XOSC_BASE + 0x00)
#define XOSC_STATUS   REG(XOSC_BASE + 0x04)
#define XOSC_STARTUP  REG(XOSC_BASE + 0x0c)
#define XOSC_CTRL_FREQ_RANGE_1_15MHZ  0xaa0u
#define XOSC_CTRL_ENABLE              (0xfabu << 12)
#define XOSC_STATUS_STABLE            (1u << 31)

/* PLL_SYS */
#define PLL_SYS_CS         REG(PLL_SYS_BASE + 0x0)
#define PLL_SYS_PWR        REG(PLL_SYS_BASE + 0x4)
#define PLL_SYS_FBDIV_INT  REG(PLL_SYS_BASE + 0x8)
#define PLL_SYS_PRIM       REG(PLL_SYS_BASE + 0xc)
#define PLL_CS_LOCK        (1u << 31)
#define PLL_PWR_PD         (1u << 0)
#define PLL_PWR_POSTDIVPD  (1u << 3)
#define PLL_PWR_VCOPD      (1u << 5)

/* CLOCKS */
#define CLOCKS_CLK_REF_CTRL      REG(CLOCKS_BASE + 0x30)
#define CLOCKS_CLK_REF_SELECTED  REG(CLOCKS_BASE + 0x38)
#define CLOCKS_CLK_SYS_CTRL      REG(CLOCKS_BASE + 0x3c)
#define CLOCKS_CLK_SYS_SELECTED  REG(CLOCKS_BASE + 0x44)
#define CLOCKS_CLK_PERI_CTRL     REG(CLOCKS_BASE + 0x48)
#define CLOCKS_CLK_REF_SRC_XOSC  2u
#define CLOCKS_CLK_PERI_ENABLE   (1u << 11)

/* WATCHDOG: its tick, the timer's microsecond */
#define WATCHDOG_TICK         REG(WATCHDOG_BASE + 0x2c)
#define WATCHDOG_TICK_ENABLE  (1u << 9)

/* TIMER: a 64-bit count of microseconds */
#define TIMER_TIMEHR    REG(TIMER_BASE + 0x08)
#define TIMER_TIMELR    REG(TIMER_BASE + 0x0c)
#define TIMER_TIMERAWH  REG(TIMER_BASE + 0x24)
#define TIMER_TIMERAWL  REG(TIMER_BASE + 0x28)

/* IO_BANK0: GPIOn_CTRL, its function (FUNCSEL) */
#define IO_BANK0_GPIO_CTRL(n)  REG(IO_BANK0_BASE + 0x04 + 8u * (n))
/* PADS_BANK0: GPIOn's pad: its input enabled, its output disabled, its pulls */
#define PADS_BANK0_GPIO(n)     REG(PADS_BANK0_BASE + 0x04 + 4u * (n))
#define PADS_OD   (1u << 7)
#define PADS_IE   (1u << 6)
#define PADS_PUE  (1u << 3)
#define PADS_PDE  (1u << 2)

/* SIO: the GPIOs driven by the cores */
#define SIO_GPIO_IN       REG(SIO_BASE + 0x04)
#define SIO_GPIO_OUT      REG(SIO_BASE + 0x10)
#define SIO_GPIO_OUT_SET  REG(SIO_BASE + 0x14)
#define SIO_GPIO_OUT_CLR  REG(SIO_BASE + 0x18)
#define SIO_GPIO_OUT_XOR  REG(SIO_BASE + 0x1c)
#define SIO_GPIO_OE       REG(SIO_BASE + 0x20)
#define SIO_GPIO_OE_SET   REG(SIO_BASE + 0x24)
#define SIO_GPIO_OE_CLR   REG(SIO_BASE + 0x28)

/* the UARTs (Arm's PL011) */
typedef struct {
  volatile uint32_t dr, rsr, _r0[4], fr, _r1, ilpr, ibrd, fbrd, lcr_h, cr, ifls, imsc, ris, mis, icr, dmacr;
} uart_hw_t;
#define UART_FR_TXFF  (1u << 5)
#define UART_FR_RXFE  (1u << 4)
#define UART_FR_BUSY  (1u << 3)
#define UART_LCR_H_WLEN_8  (3u << 5)
#define UART_LCR_H_FEN     (1u << 4)
#define UART_CR_UARTEN     (1u << 0)
#define UART_CR_TXE        (1u << 8)
#define UART_CR_RXE        (1u << 9)

/* the Cortex-M0+'s SysTick and NVIC */
#define SYST_CSR    REG(PPB_BASE + 0xe010)
#define SYST_RVR    REG(PPB_BASE + 0xe014)
#define SYST_CVR    REG(PPB_BASE + 0xe018)
#define NVIC_ISER   REG(PPB_BASE + 0xe100)
#define NVIC_ICER   REG(PPB_BASE + 0xe180)

#endif
`;

/** pico.h: Silinx's library, by the Pico SDK's names. */
export const PICO_H = String.raw`/* Silinx's library of the Raspberry Pi Pico (#9231): GPIO, the timer, the UARTs, stdio, by the Pico SDK's names.
 * Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_PICO_H
#define SILINX_PICO_H
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "rp2040.h"

#ifdef SILINX_PICO_LED
#define PICO_DEFAULT_LED_PIN SILINX_PICO_LED
#endif
#define PICO_DEFAULT_UART 0
#define PICO_DEFAULT_UART_TX_PIN 0
#define PICO_DEFAULT_UART_RX_PIN 1
#define PICO_DEFAULT_UART_BAUD_RATE 115200

/* the clocks Silinx's SystemInit sets: clk_sys and clk_peri 125 MHz (the PLL on the 12 MHz crystal) */
extern uint32_t SystemCoreClock;

/* the functions below that are only a few instructions: put where they are called, as the line that calls them for a
   debugger (a breakpoint on gpio_put(...) or sleep_ms(...) stops there) */
#define SILINX_INLINE static inline __attribute__((nodebug))

/* GPIO */
enum gpio_function { GPIO_FUNC_SPI = 1, GPIO_FUNC_UART = 2, GPIO_FUNC_I2C = 3, GPIO_FUNC_PWM = 4, GPIO_FUNC_SIO = 5, GPIO_FUNC_NULL = 0x1f };
#define GPIO_OUT 1
#define GPIO_IN 0
void gpio_set_function(unsigned gpio, enum gpio_function fn);
void gpio_init(unsigned gpio);
void gpio_set_pulls(unsigned gpio, bool up, bool down);
SILINX_INLINE void gpio_pull_up(unsigned gpio) { gpio_set_pulls(gpio, true, false); }
SILINX_INLINE void gpio_pull_down(unsigned gpio) { gpio_set_pulls(gpio, false, true); }
SILINX_INLINE void gpio_disable_pulls(unsigned gpio) { gpio_set_pulls(gpio, false, false); }
SILINX_INLINE void gpio_set_dir(unsigned gpio, bool out) { if (out) SIO_GPIO_OE_SET = 1u << gpio; else SIO_GPIO_OE_CLR = 1u << gpio; }
SILINX_INLINE void gpio_put(unsigned gpio, bool value) { if (value) SIO_GPIO_OUT_SET = 1u << gpio; else SIO_GPIO_OUT_CLR = 1u << gpio; }
SILINX_INLINE bool gpio_get(unsigned gpio) { return (SIO_GPIO_IN >> gpio) & 1u; }
SILINX_INLINE void gpio_xor_mask(uint32_t mask) { SIO_GPIO_OUT_XOR = mask; }
SILINX_INLINE void gpio_put_all(uint32_t value) { SIO_GPIO_OUT = value; }
SILINX_INLINE uint32_t gpio_get_all(void) { return SIO_GPIO_IN; }

/* the timer: microseconds since the start */
SILINX_INLINE uint32_t time_us_32(void) { return TIMER_TIMERAWL; }
uint64_t time_us_64(void);
void busy_wait_us(uint64_t us);
SILINX_INLINE void sleep_us(uint64_t us) { busy_wait_us(us); }
SILINX_INLINE void sleep_ms(uint32_t ms) { busy_wait_us(1000ull * ms); }

/* the UARTs: 8 data bits, no parity, 1 stop bit */
typedef uart_hw_t uart_inst_t;
#define uart0 ((uart_inst_t *) UART0_BASE)
#define uart1 ((uart_inst_t *) UART1_BASE)
unsigned uart_init(uart_inst_t *uart, unsigned baudrate);
unsigned uart_set_baudrate(uart_inst_t *uart, unsigned baudrate);
SILINX_INLINE bool uart_is_writable(uart_inst_t *uart) { return !(uart->fr & UART_FR_TXFF); }
SILINX_INLINE bool uart_is_readable(uart_inst_t *uart) { return !(uart->fr & UART_FR_RXFE); }
SILINX_INLINE void uart_putc_raw(uart_inst_t *uart, char c) { while (!uart_is_writable(uart)) { } uart->dr = (uint8_t) c; }
/* (#9716: as the Pico SDK's by default, PICO_UART_DEFAULT_CRLF 0: a line feed sent as it is; printf's is translated, below) */
SILINX_INLINE void uart_putc(uart_inst_t *uart, char c) { uart_putc_raw(uart, c); }
void uart_puts(uart_inst_t *uart, const char *s);
char uart_getc(uart_inst_t *uart);
void uart_tx_wait_blocking(uart_inst_t *uart);

/* stdio (printf, getchar) on UART0, GP0 and GP1, at 115200 baud */
bool stdio_init_all(void);

#endif
`;

/** pico.c: the library's functions, and stdio for picolibc (clang's) and newlib (gcc's). */
export const PICO_C = String.raw`/* Silinx's library of the Raspberry Pi Pico (#9231). Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#include <stdio.h>
#include "pico.h"

static void unreset(uint32_t blocks) {
  REG_CLR(RESETS_BASE) = blocks;
  while ((RESETS_RESET_DONE & blocks) != blocks) { }
}

void gpio_set_function(unsigned gpio, enum gpio_function fn) {
  /* its pad: input enabled, output not disabled; then its function */
  PADS_BANK0_GPIO(gpio) = (PADS_BANK0_GPIO(gpio) & ~PADS_OD) | PADS_IE;
  IO_BANK0_GPIO_CTRL(gpio) = fn;
}

void gpio_init(unsigned gpio) {
  SIO_GPIO_OE_CLR = 1u << gpio;
  SIO_GPIO_OUT_CLR = 1u << gpio;
  gpio_set_function(gpio, GPIO_FUNC_SIO);
}

void gpio_set_pulls(unsigned gpio, bool up, bool down) {
  PADS_BANK0_GPIO(gpio) = (PADS_BANK0_GPIO(gpio) & ~(PADS_PUE | PADS_PDE)) | (up ? PADS_PUE : 0) | (down ? PADS_PDE : 0);
}

uint64_t time_us_64(void) {
  /* the high word read again until it is the same on both sides of the low one */
  uint32_t hi = TIMER_TIMERAWH, lo;
  for (;;) {
    lo = TIMER_TIMERAWL;
    uint32_t again = TIMER_TIMERAWH;
    if (again == hi) break;
    hi = again;
  }
  return ((uint64_t) hi << 32) | lo;
}

void busy_wait_us(uint64_t us) {
  uint64_t end = time_us_64() + us;
  while (time_us_64() < end) { }
}

unsigned uart_set_baudrate(uart_inst_t *uart, unsigned baudrate) {
  /* the PL011's divisor, 64ths: clk_peri * 4 / baudrate, rounded */
  uint32_t div = (8u * SystemCoreClock) / baudrate, ibrd = div >> 7, fbrd;
  if (ibrd == 0) { ibrd = 1; fbrd = 0; }
  else if (ibrd >= 65535) { ibrd = 65535; fbrd = 0; }
  else fbrd = ((div & 0x7f) + 1) / 2;
  uart->ibrd = ibrd;
  uart->fbrd = fbrd;
  uart->lcr_h = uart->lcr_h;   /* (the divisors taken by a write of LCR_H) */
  return (4u * SystemCoreClock) / (64u * ibrd + fbrd);
}

unsigned uart_init(uart_inst_t *uart, unsigned baudrate) {
  uint32_t block = uart == uart0 ? RESETS_UART0 : RESETS_UART1;
  REG_SET(RESETS_BASE) = block;
  unreset(block);
  unsigned baud = uart_set_baudrate(uart, baudrate);
  uart->lcr_h = UART_LCR_H_WLEN_8 | UART_LCR_H_FEN;
  uart->cr = UART_CR_UARTEN | UART_CR_TXE | UART_CR_RXE;
  return baud;
}

void uart_puts(uart_inst_t *uart, const char *s) {
  while (*s) uart_putc(uart, *s++);
}

char uart_getc(uart_inst_t *uart) {
  while (!uart_is_readable(uart)) { }
  return (char) uart->dr;
}

void uart_tx_wait_blocking(uart_inst_t *uart) {
  while (uart->fr & UART_FR_BUSY) { }
}

/* stdio: on UART0 once stdio_init_all has set it up, nowhere before */
static uart_inst_t *stdio_uart;

bool stdio_init_all(void) {
  uart_init(uart0, PICO_DEFAULT_UART_BAUD_RATE);
  gpio_set_function(PICO_DEFAULT_UART_TX_PIN, GPIO_FUNC_UART);
  gpio_set_function(PICO_DEFAULT_UART_RX_PIN, GPIO_FUNC_UART);
  stdio_uart = uart0;
  return true;
}

/* a line feed sent as CR LF, as the Pico SDK's stdio (PICO_STDIO_DEFAULT_CRLF 1): one the program writes after its own CR as it is */
static void stdio_put(char c) {
  static bool after_cr;
  if (!stdio_uart) return;
  if (c == '\n' && !after_cr) uart_putc_raw(stdio_uart, '\r');
  uart_putc_raw(stdio_uart, c);
  after_cr = c == '\r';
}

#ifdef __PICOLIBC__
static int silinx_put(char c, FILE *f) { (void) f; stdio_put(c); return (unsigned char) c; }
static int silinx_get(FILE *f) { (void) f; return stdio_uart ? (unsigned char) uart_getc(stdio_uart) : EOF; }
static FILE silinx_stdio = FDEV_SETUP_STREAM(silinx_put, silinx_get, NULL, _FDEV_SETUP_RW);
__attribute__((weak)) FILE *const stdin = &silinx_stdio;
__attribute__((weak)) FILE *const stdout = &silinx_stdio;
__attribute__((weak)) FILE *const stderr = &silinx_stdio;
#else
int _write(int fd, const char *s, int n) { (void) fd; for (int i = 0; i < n; i++) stdio_put(s[i]); return n; }
int _read(int fd, char *s, int n) { (void) fd; if (!stdio_uart || n <= 0) return 0; s[0] = uart_getc(stdio_uart); return 1; }
#endif
`;
