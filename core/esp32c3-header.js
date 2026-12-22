// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The files of a C program of the ESP32-C3 (#9232, phase 3) that Silinx writes in its build (silinx/): esp32c3.h, the
// chip's registers (the names, addresses and bits of Espressif's Technical Reference Manual, version 1.4: those a first
// program and Silinx's library use), and Silinx's small library, silinx.h and silinx.c: GPIO, the time, the UARTs, stdio on
// UART0, by the Raspberry Pi Pico's names where they fit (gpio_put, sleep_ms, uart_puts, stdio_init_all…, as
// core/rp2040-header.js has them), with the same arguments and behaviour, so that a program moves between the two boards: its pins alone change (pico.h is
// here too, silinx.h by the Pico's name). What does
// not fit: gpio_set_function is for a plain pin and for UART0's own two (GPIO21, GPIO20), an error at the build on another;
// UART1 has none of its own, its pins any two through the GPIO matrix: uart_set_pins. Written by
// Silinx, none of the Pico SDK's or ESP-IDF's code. No ESP32-C3's program in C is offered yet (its compiler).
// Isomorphic ES module, no DOM, no imports.

/** esp32c3.h: the registers, as `REG(address)` (a volatile 32-bit word) and their bits. */
export const ESP32C3_H = String.raw`/* Silinx: the ESP32-C3's registers (#9232), by its Technical Reference Manual's names. Copyright 2026 Pedro Maló,
 * AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_ESP32C3_H
#define SILINX_ESP32C3_H
#include <stdint.h>

#define REG(a) (*(volatile uint32_t *) (a))

#define UART0_BASE      0x60000000u
#define GPIO_BASE       0x60004000u
#define RTC_CNTL_BASE   0x60008000u
#define IO_MUX_BASE     0x60009000u
#define UART1_BASE      0x60010000u
#define TIMG0_BASE      0x6001f000u
#define TIMG1_BASE      0x60020000u
#define SYSTIMER_BASE   0x60023000u
#define SYSTEM_BASE     0x600c0000u
#define INTERRUPT_BASE  0x600c2000u

/* the pins: GPIO0 to GPIO21 (the registers' names end in _REG, the manual's: GPIO_OUT and GPIO_IN are the library's
 * directions, as the Pico's) */
#define GPIO_OUT_REG           REG(GPIO_BASE + 0x04)
#define GPIO_OUT_W1TS_REG      REG(GPIO_BASE + 0x08)
#define GPIO_OUT_W1TC_REG      REG(GPIO_BASE + 0x0c)
#define GPIO_ENABLE_REG        REG(GPIO_BASE + 0x20)
#define GPIO_ENABLE_W1TS_REG   REG(GPIO_BASE + 0x24)
#define GPIO_ENABLE_W1TC_REG   REG(GPIO_BASE + 0x28)
#define GPIO_IN_REG            REG(GPIO_BASE + 0x3c)
#define GPIO_STATUS_REG        REG(GPIO_BASE + 0x44)
#define GPIO_STATUS_W1TC_REG   REG(GPIO_BASE + 0x4c)
#define GPIO_PIN(n)            REG(GPIO_BASE + 0x74 + 4u * (n))
/* the GPIO matrix: a peripheral's input signal s from a pin, a pin's output signal */
#define GPIO_FUNC_IN_SEL(s)   REG(GPIO_BASE + 0x154 + 4u * (s))
#define GPIO_FUNC_OUT_SEL(n)  REG(GPIO_BASE + 0x554 + 4u * (n))
#define GPIO_SIG_IN_SEL       (1u << 6)
#define SIG_GPIO_OUT          128u
#define SIG_U0RXD             6u
#define SIG_U0TXD             6u
#define SIG_U1RXD             9u
#define SIG_U1TXD             9u

/* the IO MUX: a pin's function (1: the GPIO matrix's), its input enabled, its pulls */
#define IO_MUX_GPIO(n)  REG(IO_MUX_BASE + 0x04 + 4u * (n))
#define FUN_WPD         (1u << 7)
#define FUN_WPU         (1u << 8)
#define FUN_IE          (1u << 9)
#define MCU_SEL(f)      ((uint32_t) (f) << 12)

/* the system registers: the clocks, the peripherals' */
#define SYSTEM_CPU_PER_CONF     REG(SYSTEM_BASE + 0x08)
#define SYSTEM_PERIP_CLK_EN0    REG(SYSTEM_BASE + 0x10)
#define SYSTEM_PERIP_RST_EN0    REG(SYSTEM_BASE + 0x18)
#define SYSTEM_SYSCLK_CONF      REG(SYSTEM_BASE + 0x58)
#define SYSTEM_CPUPERIOD_SEL_160MHZ  1u
#define SYSTEM_PLL_FREQ_480MHZ  (1u << 2)
#define SYSTEM_SOC_CLK_SEL_PLL  (1u << 10)
#define SYSTEM_SOC_CLK_SEL_MASK (3u << 10)
/* (the same bits of SYSTEM_PERIP_CLK_EN0, a UART's clock, and of SYSTEM_PERIP_RST_EN0, its reset) */
#define SYSTEM_UART0            (1u << 2)
#define SYSTEM_UART1            (1u << 5)
#define SYSTEM_UART_MEM_CLK_EN  (1u << 24)

/* the system timer: 52 bits at 16 MHz, read through a latch */
#define SYSTIMER_UNIT0_OP        REG(SYSTIMER_BASE + 0x04)
#define SYSTIMER_UNIT0_VALUE_HI  REG(SYSTIMER_BASE + 0x40)
#define SYSTIMER_UNIT0_VALUE_LO  REG(SYSTIMER_BASE + 0x44)
#define SYSTIMER_UNIT0_UPDATE       (1u << 30)
#define SYSTIMER_UNIT0_VALUE_VALID  (1u << 29)

/* the watchdogs (Silinx's startup turns them off) */
#define RTC_CNTL_WDTCONFIG0    REG(RTC_CNTL_BASE + 0x90)
#define RTC_CNTL_WDTWPROTECT   REG(RTC_CNTL_BASE + 0xa8)
#define RTC_CNTL_SWD_CONF      REG(RTC_CNTL_BASE + 0xac)
#define RTC_CNTL_SWD_WPROTECT  REG(RTC_CNTL_BASE + 0xb0)
#define TIMG_WDTCONFIG0(g)     REG((g) + 0x48)
#define TIMG_WDTWPROTECT(g)    REG((g) + 0x64)

/* the UARTs */
typedef struct {
  volatile uint32_t fifo, int_raw, int_st, int_ena, int_clr, clkdiv, rx_filt, status, conf0, conf1, _r0[17], fsm_status, _r1[2], clk_conf, _r2, id;
} uart_hw_t;
#define UART_CLKDIV_FRAG(x)  ((uint32_t) (x) << 20)
#define UART_RXFIFO_CNT(s)   ((s) & 0x3ffu)
#define UART_TXFIFO_CNT(s)   (((s) >> 16) & 0x3ffu)
#define UART_ST_UTX_OUT(s)   (((s) >> 4) & 15u)
#define UART_MEM_CLK_EN      (1u << 28)
#define UART_8N1             ((1u << 4) | (3u << 2))
#define UART_SCLK_DIV(n)     (((uint32_t) (n) - 1u) << 12)
#define UART_SCLK_XTAL       (3u << 20)
#define UART_SCLK_EN         ((1u << 22) | (1u << 24) | (1u << 25))
#define UART_RST_CORE        (1u << 23)
#define UART_REG_UPDATE      (1u << 31)
#define UART_UPDATE_CTRL     (1u << 30)

#endif
`;

/** silinx.h: Silinx's library, by the Pico's names where they fit. */
export const SILINX_H = String.raw`/* Silinx's library of the ESP32-C3 (#9232): GPIO, the time, the UARTs, stdio, by the Raspberry Pi Pico's names where
 * they fit. Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_LIBRARY_H
#define SILINX_LIBRARY_H
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp32c3.h"

/* stdio's UART, by the Pico's names: UART0 on its own pins, its bridge's on a board that has one */
#define PICO_DEFAULT_UART 0
#define PICO_DEFAULT_UART_TX_PIN 21
#define PICO_DEFAULT_UART_RX_PIN 20
#define PICO_DEFAULT_UART_BAUD_RATE 115200

/* the CPU's clock Silinx's SystemInit sets: 160 MHz */
extern uint32_t SystemCoreClock;

/* the functions below that are only a few instructions: put where they are called, as the line that calls them for a
   debugger (a breakpoint on gpio_put(...) or sleep_ms(...) stops there) */
#define SILINX_INLINE static inline __attribute__((nodebug))

/* GPIO: GPIO0 to GPIO21 (GPIO12 to GPIO17 are the flash's on most modules, GPIO18 and GPIO19 the USB's) */
#define GPIO_OUT 1
#define GPIO_IN 0
/* a pin's function: a plain pin's (SIO, the Pico's name), or UART0's on its own pins; UART1's are uart_set_pins's */
enum gpio_function { GPIO_FUNC_UART = 2, GPIO_FUNC_SIO = 5 };
void gpio_set_function(unsigned gpio, enum gpio_function fn)
#ifdef __clang__
  __attribute__((diagnose_if(fn == GPIO_FUNC_UART && gpio != PICO_DEFAULT_UART_TX_PIN && gpio != PICO_DEFAULT_UART_RX_PIN,
    "on the ESP32-C3 only GPIO21 and GPIO20 are a UART's own (uart0's): give a UART other pins by uart_set_pins(uart, tx, rx)", "error")))
#endif
  ;
void gpio_init(unsigned gpio);
void gpio_set_pulls(unsigned gpio, bool up, bool down);
SILINX_INLINE void gpio_pull_up(unsigned gpio) { gpio_set_pulls(gpio, true, false); }
SILINX_INLINE void gpio_pull_down(unsigned gpio) { gpio_set_pulls(gpio, false, true); }
SILINX_INLINE void gpio_disable_pulls(unsigned gpio) { gpio_set_pulls(gpio, false, false); }
SILINX_INLINE void gpio_set_dir(unsigned gpio, bool out) { if (out) GPIO_ENABLE_W1TS_REG = 1u << gpio; else GPIO_ENABLE_W1TC_REG = 1u << gpio; }
SILINX_INLINE void gpio_put(unsigned gpio, bool value) { if (value) GPIO_OUT_W1TS_REG = 1u << gpio; else GPIO_OUT_W1TC_REG = 1u << gpio; }
SILINX_INLINE bool gpio_get(unsigned gpio) { return (GPIO_IN_REG >> gpio) & 1u; }
/* (the chip has no register that toggles: read, then written, an interrupt's change between the two lost) */
SILINX_INLINE void gpio_xor_mask(uint32_t mask) { GPIO_OUT_REG = GPIO_OUT_REG ^ mask; }
SILINX_INLINE void gpio_put_all(uint32_t value) { GPIO_OUT_REG = value; }
SILINX_INLINE uint32_t gpio_get_all(void) { return GPIO_IN_REG; }

/* the time: microseconds since the chip's reset, from the system timer (not to be called from an interrupt too: its
   latch is one) */
uint64_t time_us_64(void);
SILINX_INLINE uint32_t time_us_32(void) { return (uint32_t) time_us_64(); }
void busy_wait_us(uint64_t us);
SILINX_INLINE void sleep_us(uint64_t us) { busy_wait_us(us); }
SILINX_INLINE void sleep_ms(uint32_t ms) { busy_wait_us(1000ull * ms); }

/* the UARTs: 8 data bits, no parity, 1 stop bit; their pins by gpio_set_function (uart0's own) or any two by
   uart_set_pins */
typedef uart_hw_t uart_inst_t;
#define uart0 ((uart_inst_t *) UART0_BASE)
#define uart1 ((uart_inst_t *) UART1_BASE)
unsigned uart_init(uart_inst_t *uart, unsigned baudrate);
unsigned uart_set_baudrate(uart_inst_t *uart, unsigned baudrate);
void uart_set_pins(uart_inst_t *uart, unsigned tx, unsigned rx);
SILINX_INLINE bool uart_is_writable(uart_inst_t *uart) { return UART_TXFIFO_CNT(uart->status) < 128u; }
SILINX_INLINE bool uart_is_readable(uart_inst_t *uart) { return UART_RXFIFO_CNT(uart->status) != 0u; }
SILINX_INLINE void uart_putc_raw(uart_inst_t *uart, char c) { while (!uart_is_writable(uart)) { } uart->fifo = (uint8_t) c; }
SILINX_INLINE void uart_putc(uart_inst_t *uart, char c) { if (c == '\n') uart_putc_raw(uart, '\r'); uart_putc_raw(uart, c); }
void uart_puts(uart_inst_t *uart, const char *s);
char uart_getc(uart_inst_t *uart);
void uart_tx_wait_blocking(uart_inst_t *uart);

/* stdio (printf, getchar) on UART0, GPIO21 and GPIO20, at 115200 baud */
bool stdio_init_all(void);

#endif
`;

/** pico.h: the library by the Pico's name, for a program that moves between the two. */
export const PICO_H = String.raw`/* Silinx (#9232): a Raspberry Pi Pico's program on the ESP32-C3, its library Silinx's of this chip. */
#include "silinx.h"
`;

/** silinx.c: the library's functions, and stdio for picolibc (clang's). */
export const SILINX_C = String.raw`/* Silinx's library of the ESP32-C3 (#9232). Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#include <stdio.h>
#include "silinx.h"

/* pin gpio given to the GPIO matrix, its input enabled */
static void to_matrix(unsigned gpio) {
  IO_MUX_GPIO(gpio) = (IO_MUX_GPIO(gpio) & ~MCU_SEL(7)) | MCU_SEL(1) | FUN_IE;
}

void gpio_set_function(unsigned gpio, enum gpio_function fn) {
  if (fn == GPIO_FUNC_SIO) GPIO_FUNC_OUT_SEL(gpio) = SIG_GPIO_OUT;
  else if (gpio == PICO_DEFAULT_UART_TX_PIN) GPIO_FUNC_OUT_SEL(gpio) = SIG_U0TXD;
  else if (gpio == PICO_DEFAULT_UART_RX_PIN) GPIO_FUNC_IN_SEL(SIG_U0RXD) = GPIO_SIG_IN_SEL | gpio;
  else return;
  to_matrix(gpio);
}

void gpio_init(unsigned gpio) {
  GPIO_ENABLE_W1TC_REG = 1u << gpio;
  GPIO_OUT_W1TC_REG = 1u << gpio;
  gpio_set_function(gpio, GPIO_FUNC_SIO);
}

void gpio_set_pulls(unsigned gpio, bool up, bool down) {
  IO_MUX_GPIO(gpio) = (IO_MUX_GPIO(gpio) & ~(FUN_WPU | FUN_WPD)) | (up ? FUN_WPU : 0u) | (down ? FUN_WPD : 0u);
}

uint64_t time_us_64(void) {
  SYSTIMER_UNIT0_OP = SYSTIMER_UNIT0_UPDATE;
  while (!(SYSTIMER_UNIT0_OP & SYSTIMER_UNIT0_VALUE_VALID)) { }
  uint32_t lo = SYSTIMER_UNIT0_VALUE_LO, hi = SYSTIMER_UNIT0_VALUE_HI;
  return (((uint64_t) hi << 32) | lo) >> 4;
}

void busy_wait_us(uint64_t us) {
  uint64_t end = time_us_64() + us;
  while (time_us_64() < end) { }
}

/* the registers that the UART's own clock takes (the manual's 26.5.1): UART_UPDATE_CTRL cleared and the last update ended
   before they are written, then an update asked for */
static void uart_begin(uart_inst_t *uart) {
  uart->id &= ~(UART_UPDATE_CTRL | UART_REG_UPDATE);
  while (uart->id & UART_REG_UPDATE) { }
}

static void uart_update(uart_inst_t *uart) {
  uart->id |= UART_REG_UPDATE;
  while (uart->id & UART_REG_UPDATE) { }
}

unsigned uart_set_baudrate(uart_inst_t *uart, unsigned baudrate) {
  /* from the 40 MHz crystal, whatever the CPU's clock: a divider of 1 to 256, then one of 12 bits and 4 of fraction */
  uint32_t pre = (40000000u / baudrate) / 4095u + 1u;
  if (pre > 256u) pre = 256u;
  uint32_t div = (640000000u + pre * baudrate / 2u) / (pre * baudrate);
  if (div > 65535u) div = 65535u;
  if (div < 16u) div = 16u;
  uart_begin(uart);
  uart->clk_conf = UART_SCLK_XTAL | UART_SCLK_EN | UART_SCLK_DIV(pre);
  uart->clkdiv = (div >> 4) | UART_CLKDIV_FRAG(div & 15u);
  uart_update(uart);
  return 640000000u / (pre * div);
}

unsigned uart_init(uart_inst_t *uart, unsigned baudrate) {
  uint32_t block = uart == uart0 ? SYSTEM_UART0 : SYSTEM_UART1;
  SYSTEM_PERIP_CLK_EN0 |= block | SYSTEM_UART_MEM_CLK_EN;
  SYSTEM_PERIP_RST_EN0 &= ~block;
  /* what the chip's boot still sends on UART0, sent; then the whole UART reset, as the manual has it (section 26.5.2) */
  uart_tx_wait_blocking(uart);
  uart->clk_conf |= UART_RST_CORE;
  SYSTEM_PERIP_RST_EN0 |= block;
  SYSTEM_PERIP_RST_EN0 &= ~block;
  uart->clk_conf &= ~UART_RST_CORE;
  unsigned baud = uart_set_baudrate(uart, baudrate);
  uart->conf0 = UART_MEM_CLK_EN | UART_8N1;
  uart_update(uart);
  return baud;
}

void uart_set_pins(uart_inst_t *uart, unsigned tx, unsigned rx) {
  GPIO_FUNC_OUT_SEL(tx) = uart == uart0 ? SIG_U0TXD : SIG_U1TXD;
  to_matrix(tx);
  to_matrix(rx);
  gpio_set_pulls(rx, true, false);
  GPIO_FUNC_IN_SEL(uart == uart0 ? SIG_U0RXD : SIG_U1RXD) = GPIO_SIG_IN_SEL | rx;
}

void uart_puts(uart_inst_t *uart, const char *s) {
  while (*s) uart_putc(uart, *s++);
}

char uart_getc(uart_inst_t *uart) {
  while (!uart_is_readable(uart)) { }
  return (char) uart->fifo;
}

/* the last byte's frame ended: the FIFO empty and the transmitter idle */
void uart_tx_wait_blocking(uart_inst_t *uart) {
  while (UART_TXFIFO_CNT(uart->status) || UART_ST_UTX_OUT(uart->fsm_status)) { }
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

static int silinx_put(char c, FILE *f) { (void) f; if (stdio_uart) uart_putc(stdio_uart, c); return (unsigned char) c; }
static int silinx_get(FILE *f) { (void) f; return stdio_uart ? (unsigned char) uart_getc(stdio_uart) : EOF; }
static FILE silinx_stdio = FDEV_SETUP_STREAM(silinx_put, silinx_get, NULL, _FDEV_SETUP_RW);
__attribute__((weak)) FILE *const stdin = &silinx_stdio;
__attribute__((weak)) FILE *const stdout = &silinx_stdio;
__attribute__((weak)) FILE *const stderr = &silinx_stdio;
`;
