/* Silinx (@silinx/xc16, #7816): _exit, where picolibc's exit and abort end: the PIC24 resets, as Silinx's crt0 does
   when main returns. */
#include <stdlib.h>

void _exit(int status) {
  (void)status;
  for (;;) __asm__ volatile ("reset");
}
