/* The processing system's program of the crc-zynq example (Silinx, #9246): bare metal on the Cortex-A9 of Digilent
 * Zybo Z7, after Silinx's ps7_init (its clocks, its MIO). It prints the CRC-32 of a text on the USB-UART at 115200
 * baud. crc_byte, the work of it, can be moved into the programmable logic and back: right-click it, Move Function to
 * the PL. What the program prints stays the same. */
#include <stdint.h>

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

static void uart_puthex(uint32_t n) {
  for (int i = 28; i >= 0; i -= 4) uart_put("0123456789ABCDEF"[(n >> i) & 15]);
}

/* one byte more in a CRC-32 (IEEE 802.3's, as Ethernet and ZIP files use it), a bit at a time */
uint32_t crc_byte(uint32_t crc, uint8_t data) {
  crc ^= data;
  for (int i = 0; i < 8; i++) {
    crc = (crc & 1) ? (crc >> 1) ^ 0xEDB88320u : crc >> 1;
  }
  return crc;
}

static uint32_t crc32(const char *s) {
  uint32_t crc = 0xFFFFFFFFu;
  for (; *s; s++) crc = crc_byte(crc, (uint8_t)*s);
  return ~crc;
}

int main(void) {
  const char *text = "123456789";   /* the usual check: its CRC-32 is CBF43926 */
  uart_init();
  uart_puts("CRC-32 of ");
  uart_puts(text);
  uart_puts(": ");
  uart_puthex(crc32(text));
  uart_puts("\n");
  for (;;) { }
}
