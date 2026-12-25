/* The processing system's program of the irq-zynq example (Silinx, #4692): bare metal on the Cortex-A9 of Digilent
 * Zybo Z7, after Silinx's ps7_init (its clocks, its MIO, the PL's level shifters). The PL's counter interrupts it at
 * each step, a quarter of a second of FCLK0's 50 MHz: the program sleeps until then, and prints the count its interrupt
 * function read on the USB-UART at 115200 baud. The registers and the interrupt are cnt_regs.h's, the Header of
 * cnt_regs.regs.json; Silinx's startup code calls cnt_regs_irq. */
#include <stdint.h>
#include "cnt_regs.h"

#define REG(a) (*(volatile uint32_t *)(a))

/* UART1: MIO 48 (TX), 49 (RX); its clock 100 MHz */
#define UART_CR    REG(0xE0001000)
#define UART_MR    REG(0xE0001004)
#define UART_BRGR  REG(0xE0001018)
#define UART_SR    REG(0xE000102C)
#define UART_FIFO  REG(0xE0001030)
#define UART_BDIV  REG(0xE0001034)
#define SR_TXFULL  (1u << 4)

static void uart_init(void) {
  UART_CR = 0x28;              /* TX and RX off */
  UART_MR = 0x20;              /* 8 bits, no parity, 1 stop bit */
  UART_BRGR = 124;             /* 100 MHz / (124 x 7): 115200 baud */
  UART_BDIV = 6;
  UART_CR = 0x03;              /* TX and RX reset */
  UART_CR = 0x14;              /* TX and RX on */
}

static void uart_put(char c) {
  while (UART_SR & SR_TXFULL) { }
  UART_FIFO = (uint32_t)c;
}

static void uart_puts(const char *s) {
  for (; *s; s++) { if (*s == '\n') uart_put('\r'); uart_put(*s); }
}

static void uart_putu(uint32_t n) {
  char d[10];
  int i = 0;
  do { d[i++] = (char)('0' + n % 10); n /= 10; } while (n);
  while (i) uart_put(d[--i]);
}

static volatile uint32_t steps, count;   /* what the interrupt tells the program */

/* called while the PL's tick is high, the CPU's interrupts off */
void cnt_regs_irq(void) {
  count = cnt_regs_read_count();
  steps = steps + 1;
  cnt_regs_write_ack(1);       /* tick low again: else it is called again at once */
}

int main(void) {
  uint32_t seen = 0;
  uart_init();
  uart_puts("The PL's counter, interrupting the Cortex-A9 of Digilent Zybo Z7\n");
  cnt_regs_irq_enable();
  cnt_regs_write_period(12500000u);   /* a step every 0.25 s of FCLK0's 50 MHz */
  cnt_regs_write_enable(1);
  for (;;) {
    /* asleep until the interrupt: looked at with the interrupts off, so that one that comes between the look and the
     * wfi is not slept through (a wfi ends at an interrupt that is off too) */
    __asm__ volatile ("cpsid i");
    if (steps == seen) __asm__ volatile ("wfi");
    __asm__ volatile ("cpsie i");
    if (steps != seen) {
      seen = steps;
      uart_puts("count: ");
      uart_putu(count);
      uart_puts("\n");
    }
  }
}
