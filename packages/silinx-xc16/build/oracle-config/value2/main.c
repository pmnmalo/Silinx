/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 2 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = STNDRD, BSEN = ON, GWRP = ON, GSS = STNDRD, CWRP = ON, CSS = ENHNCD, AIVTDIS = OFF
#pragma config BSLIM = 1023
#pragma config FNOSC = PRI, PLLMODE = PLL96DIV3, IESO = OFF
#pragma config POSCMD = HS, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSDCMD
#pragma config WDTPS = PS4, FWPSA = PR32, FWDTEN = NOSLP, WINDIS = ON, WDTWIN = WIN50, WDTCMX = LPRC, WDTCLK = FRC
#pragma config BOREN = SWC, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = PGX3, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = SINGLE

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
