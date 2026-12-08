/* @silinx/xc16's oracle (#7815): the registers' bit fields, as programs written for XC16 use them (LATAbits.LATA0,
   T1CONbits.TCKPS, IFS0bits.T1IF): single bits, multi-bit fields and their single bits, set and read. Built by XC16 on its
   own header and by the package on Silinx's, the same .hex. The LEDs (RA0..RA7) show RA2 and RA5 lit through LATAbits,
   then a byte of each result in turn, every 10 ms. */
#include <xc.h>
#include <stdint.h>

__asm__(".section __FWDT.sec, code\n\t.pword 0xFFFF9F\n\t.section __FICD.sec, code\n\t.pword 0xFFFFDF\n\t.text");

uint8_t results[9];

static void tick(void) {
  while (!IFS0bits.T1IF) { }
  IFS0bits.T1IF = 0;
}

int main(void) {
  unsigned int i;
  ANSA = 0;
  TRISAbits.TRISA0 = 0; TRISAbits.TRISA1 = 0; TRISAbits.TRISA2 = 0; TRISAbits.TRISA3 = 0;
  TRISAbits.TRISA4 = 0; TRISAbits.TRISA5 = 0; TRISAbits.TRISA6 = 0; TRISAbits.TRISA7 = 0;
  results[0] = (uint8_t)TRISA;
  PR1 = 2499;
  TMR1 = 0;
  T1CONbits.TCKPS = 1;
  T1CONbits.TON = 1;
  results[1] = (uint8_t)T1CON;
  results[2] = (uint8_t)(T1CON >> 8);
  T1CONbits.TCKPS1 = 1;
  results[3] = (uint8_t)(T1CON + T1CONbits.TCKPS);
  T1CONbits.TCKPS = 1;
  IPC0bits.T1IP = 5;
  results[4] = (uint8_t)(IPC0 >> 12);
  results[5] = (uint8_t)(IPC0bits.T1IP0 + 2 * IPC0bits.T1IP1 + 4 * SRbits.IPL);
  U1MODEbits.PDSEL = 2;
  U1MODEbits.UEN0 = 1;
  U1MODEbits.UEN1 = 1;
  results[6] = (uint8_t)U1MODE;
  results[7] = (uint8_t)(U1MODEbits.UEN + 0x10 * U1MODEbits.PDSEL1);
  results[8] = (uint8_t)(0x40 + IEC0bits.T1IE + 2 * INTCON2bits.GIE);
  LATA = 0;
  LATAbits.LATA2 = 1;
  LATAbits.LATA5 = 1;
  tick();
  for (;;) for (i = 0; i < sizeof results; i++) { LATA = results[i]; tick(); }
}
