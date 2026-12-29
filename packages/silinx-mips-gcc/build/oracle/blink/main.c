/* An LED by timer 1, polled: 8 MHz (the FRC, the peripheral bus as fast), RA0 changed every half second. */
#include <xc.h>

#pragma config FNOSC = FRC, FPBDIV = DIV_1, FWDTEN = OFF
#pragma config POSCMOD = OFF

int main(void) {
  DDPCONbits.JTAGEN = 0;  /* RA0 is the JTAG port's until then */
  TRISACLR = 1;
  LATACLR = 1;
  PR1 = 15624;            /* 0.5 s: 8 MHz / 256 / 2 */
  T1CONbits.TCKPS = 3;
  T1CONbits.ON = 1;
  for (;;) {
    while (!IFS0bits.T1IF) { }
    IFS0CLR = _IFS0_T1IF_MASK;
    LATAINV = 1;
  }
}
