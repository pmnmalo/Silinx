/* Silinx (@silinx/xc16, #7810): GCC's libgcc2.c for the PIC24. XC16 has no complex types ("Complex types not
   supported"): libgcc2.h's complex typedefs are made real ones of their parts' modes, and the complex helpers they
   declare (none built) renamed away from the compiler's own. */
#define _Complex
#define SC SF
#define DC DF
#define __mulsc3 __silinx_unused_mulsc3
#define __divsc3 __silinx_unused_divsc3
#define __muldc3 __silinx_unused_muldc3
#define __divdc3 __silinx_unused_divdc3
#include "libgcc2.c"
