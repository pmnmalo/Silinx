/* Silinx (@silinx/xc16, #7816): picolibc's standard streams on the PIC24's UART1, when the program has turned it on
   (U1MODE's UARTEN, and U1STA's UTXEN to write: its baud rate and pins are the program's); while it is off, what is
   written is dropped and a read is the end of the file. stdin.c, stdout.c and stderr.c each point at it, in an object of
   its own: a program that defines one of them (FILE *const stdout = &its own stream) has its own. */
#include <stdio.h>
#include <xc.h>

static int put(char c, FILE *f) {
  (void)f;
  if ((U1MODE & (1u << UARTEN_BIT)) && (U1STA & (1u << UTXEN_BIT))) {
    while (U1STA & (1u << UTXBF_BIT)) { }
    U1TXREG = (unsigned char)c;
  }
  return (unsigned char)c;
}

static int get(FILE *f) {
  (void)f;
  if (!(U1MODE & (1u << UARTEN_BIT))) return _FDEV_EOF;
  while (!(U1STA & (1u << URXDA_BIT))) { }
  return U1RXREG & 0xff;
}

FILE __silinx_uart1 = FDEV_SETUP_STREAM(put, get, NULL, _FDEV_SETUP_RW);
