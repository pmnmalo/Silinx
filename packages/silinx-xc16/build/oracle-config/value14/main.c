/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 14 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = STNDRD, BSEN = ON, GWRP = ON, GSS = STNDRD, CWRP = ON, CSS = DISABLED, AIVTDIS = OFF
#pragma config BSLIM = 7155
#pragma config FNOSC = DCO, PLLMODE = PLL96DIV3, IESO = OFF
#pragma config POSCMD = HS, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSDCMD
#pragma config WDTPS = PS16384, FWPSA = PR32, FWDTEN = NOSLP, WINDIS = ON, WDTWIN = WIN25, WDTCMX = LPRC, WDTCLK = FRC
#pragma config BOREN = SWC, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = PGX1, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = SINGLE

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
