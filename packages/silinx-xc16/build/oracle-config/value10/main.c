/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 10 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = DISABLED, BSEN = ON, GWRP = ON, GSS = DISABLED, CWRP = ON, CSS = ENHNCD, AIVTDIS = OFF
#pragma config BSLIM = 5111
#pragma config FNOSC = PRI, PLLMODE = PLL8X, IESO = OFF
#pragma config POSCMD = HS, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSECMD
#pragma config WDTPS = PS1024, FWPSA = PR32, FWDTEN = SWON, WINDIS = ON, WDTWIN = WIN50, WDTCMX = LPRC, WDTCLK = FRC
#pragma config BOREN = BOREN_NOSLP, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = PGX3, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = DUAL

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
