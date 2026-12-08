/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 6 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = HIGH, BSEN = ON, GWRP = ON, GSS = HIGH, CWRP = ON, CSS = DISABLED, AIVTDIS = OFF
#pragma config BSLIM = 3067
#pragma config FNOSC = DCO, PLLMODE = PLL96DIV8, IESO = OFF
#pragma config POSCMD = HS, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSECME
#pragma config WDTPS = PS64, FWPSA = PR32, FWDTEN = OFF, WINDIS = ON, WDTWIN = WIN25, WDTCMX = LPRC, WDTCLK = FRC
#pragma config BOREN = OFF, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = PGX1, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = DUALPROT

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
