/* A program of several files: a header with the configuration words, a source with data of its own, an assembly routine. */
#include <xc.h>
#include "board.h"

volatile unsigned result[2];

int main(void) {
  result[0] = next();
  result[1] = swap(result[0]);
  return 0;
}
