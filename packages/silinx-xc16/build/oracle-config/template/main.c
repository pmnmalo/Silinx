/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): the new source's two settings */
#include <xc.h>

#pragma config JTAGEN = OFF
#pragma config FWDTEN = OFF

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
