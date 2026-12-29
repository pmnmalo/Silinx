/* Silinx (@silinx/mips-gcc, #11103): picolibc's stdout, the UART's stream (uart.c). MIT licence. */
#include <stdio.h>

extern FILE __silinx_uart;
FILE *const stdout = &__silinx_uart;
