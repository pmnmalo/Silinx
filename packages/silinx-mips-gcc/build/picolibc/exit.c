/* Silinx (@silinx/mips-gcc, #11103): _exit, where picolibc's exit and abort end: the program stops here, with no interrupt
   any more. MIT licence. */
#include <stdlib.h>
#include <xc.h>

void _exit(int status) {
  (void)status;
  __builtin_disable_interrupts();
  for (;;) { }
}
