/* Silinx (@silinx/xc16, #7816): picolibc's stdin, the UART1 stream (uart1.c) */
#include <stdio.h>

extern FILE __silinx_uart1;
FILE *const stdin = &__silinx_uart1;
