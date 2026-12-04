/* main.c: the uart example (the FPGA's: serial communication with a terminal) on an STM32 board with its shield, in C,
 * on its USB serial port at 9600 8N1 (the Nucleo's ST-Link's virtual COM port, USART2; the Blue Pill's USB-serial
 * adapter on USART1): each character received is sent back (an echo), and shown.
 *   terminal : what you type comes back
 *   LCD      : the characters received, counted in hexadecimal (00 to FF and again), and the last one
 *   LD7..LD0 : the last character received, in binary
 *   BTN0     : sends the message "Hello from Silinx!" and a line's end (CR LF) */
#include "stm32.h"
#include "shield.h"

/* a character as the LCD shows it: 'A', or its escape ('\n', '\r', '\x01') */
static char *put_char(char *p, int c) {
  *p++ = '\'';
  if (c == '\n' || c == '\r') { *p++ = '\\'; *p++ = c == '\n' ? 'n' : 'r'; }
  else if (c < 32 || c > 126) p = put_hex(put_str(p, "\\x"), (uint32_t) c, 2);
  else *p++ = (char) c;
  *p++ = '\'';
  *p = 0;
  return p;
}

int main(void) {
  shield_init();
  uint32_t count = 0;
  int last = -1;
  char row[17];
  for (;;) {
    if (pressed() & 1) serial_write("Hello from Silinx!\r\n");
    for (int c; (c = serial_read()) >= 0; ) {
      char echo[2] = { (char) c, 0 };
      serial_write(echo);
      count = (count + 1) % 256;
      last = c;
    }
    leds(last >= 0 ? (uint32_t) last : 0);
    put_hex(put_str(row, "Received "), count, 2);
    lcd_row(0, row);
    if (last >= 0) put_char(put_str(row, "Last "), last); else put_str(row, "Last -");
    lcd_row(1, row);
    sleep_ms(10);
  }
}
