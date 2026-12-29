/* Silinx (@silinx/mips-gcc, #11103): picolibc's standard streams on a UART of the chip, UART2 (the Explorer 16/32's serial
   port) or, with `__XC_UART = 1;` in the program, UART1: when the program has turned it on (UxMODE's ON; UxSTA's UTXEN to
   write, URXEN to read), its baud rate the program's. While it is off, what is written is dropped and a read is the end of
   the file. stdin.c, stdout.c and stderr.c each point at it, in an object of its own: a program that defines one of them has
   its own. MIT licence. */
#include <stdio.h>
#include <xc.h>

int __XC_UART __attribute__((weak)) = 2;

static int put(char c, FILE *f) {
  (void)f;
  if (__XC_UART == 1) {
    if (U1MODEbits.ON && U1STAbits.UTXEN) {
      while (U1STAbits.UTXBF) { }
      U1TXREG = (unsigned char)c;
    }
  } else if (U2MODEbits.ON && U2STAbits.UTXEN) {
    while (U2STAbits.UTXBF) { }
    U2TXREG = (unsigned char)c;
  }
  return (unsigned char)c;
}

static int get(FILE *f) {
  (void)f;
  if (__XC_UART == 1) {
    if (!U1MODEbits.ON || !U1STAbits.URXEN) return _FDEV_EOF;
    while (!U1STAbits.URXDA) { }
    return U1RXREG & 0xff;
  }
  if (!U2MODEbits.ON || !U2STAbits.URXEN) return _FDEV_EOF;
  while (!U2STAbits.URXDA) { }
  return U2RXREG & 0xff;
}

FILE __silinx_uart = FDEV_SETUP_STREAM(put, get, NULL, _FDEV_SETUP_RW);
