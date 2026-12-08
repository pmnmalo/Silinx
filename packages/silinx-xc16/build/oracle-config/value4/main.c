/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 4 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = DISABLED, BSEN = ON, GWRP = ON, GSS = DISABLED, CWRP = ON, CSS = STNDRD, AIVTDIS = ON
#pragma config BSLIM = 2045
#pragma config FNOSC = SOSC, PLLMODE = PLL96DIV5, IESO = OFF
#pragma config POSCMD = EC, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSECMD
#pragma config WDTPS = PS16, FWPSA = PR32, FWDTEN = SWON, WINDIS = ON, WDTWIN = WIN37, WDTCMX = LPRC, WDTCLK = SYSCLK
#pragma config BOREN = BOREN_NOSLP, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = PGX2, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = DUAL

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
