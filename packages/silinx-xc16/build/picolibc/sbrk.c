/* Silinx (@silinx/xc16, #7816): sbrk for picolibc's malloc, in the heap the pic30 linker places (its --heap=<bytes>
   option, the driver's heap: _heap to _eheap, the symbols __heap and __eheap it defines); as picolibc's
   libos/fallback/sbrk.c, on those symbols. */
#include <unistd.h>
#include <errno.h>
#include <stdint.h>

extern char _heap[], _eheap[];
static char *top = _heap;

void *sbrk(ptrdiff_t incr) {
  if (incr < 0 ? (size_t)(top - _heap) < (size_t)-incr : (size_t)(_eheap - top) < (size_t)incr) {
    errno = ENOMEM;
    return (void *)-1;
  }
  void *ret = top;
  top += incr;
  return ret;
}
