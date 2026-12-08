/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 12 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = HIGH, BSEN = ON, GWRP = ON, GSS = HIGH, CWRP = ON, CSS = STNDRD, AIVTDIS = ON
#pragma config BSLIM = 6133
#pragma config FNOSC = SOSC, PLLMODE = PLL96DIV1, IESO = OFF
#pragma config POSCMD = EC, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSECME
#pragma config WDTPS = PS4096, FWPSA = PR32, FWDTEN = OFF, WINDIS = ON, WDTWIN = WIN37, WDTCMX = LPRC, WDTCLK = SYSCLK
#pragma config BOREN = OFF, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = PGX2, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = DUALPROT

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
