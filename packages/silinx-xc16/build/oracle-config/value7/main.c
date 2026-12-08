/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 7 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = OFF, BSS = BSS_HI, BSEN = OFF, GWRP = OFF, GSS = GSS_HI, CWRP = OFF, CSS = CSS_DIS, AIVTDIS = AIVTDIS_DISABLE
#pragma config BSLIM = 3578
#pragma config FNOSC = OSCFDIV, PLLMODE = PLL96DIV12, IESO = ON
#pragma config POSCMD = NONE, OSCIOFCN = OFF, SOSCSEL = ON, PLLSS = PLL_PRI, IOL1WAY = ON, FCKSM = CSECMD
#pragma config WDTPS = PS128, FWPSA = PR128, FWDTEN = ON_DIS_SLEEP, WINDIS = OFF, WDTWIN = PS25_0, WDTCMX = WDTCLK, WDTCLK = LPRC
#pragma config BOREN = SBOREN, LPCFG = OFF, DNVPEN = ENABLE
#pragma config ICS = ICS_PGX1, JTAGEN = ON, BTSWP = OFF
#pragma config ALTCMPI = DISABLE, TMPRPIN = OFF, SOSCHP = ON, ALTVREF = ALTREFEN
#pragma config BTMODE = DUAL

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
