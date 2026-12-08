/* Silinx (@silinx/xc16, #7816): picolibc's libc/stdlib/free.c as it is (its search path, this file's name another),
   but for its diagnostic pragmas inside a function, which gcc 4.5.1 refuses: <sys/cdefs.h> read first, then its
   __GNUCLIKE_PRAGMA_DIAGNOSTIC (gcc 4.2 and later) undone. */
#include <sys/cdefs.h>
#undef __GNUCLIKE_PRAGMA_DIAGNOSTIC
#include "free.c"
