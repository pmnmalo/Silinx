/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 3 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = OFF, BSS = BSS_STD, BSEN = OFF, GWRP = OFF, GSS = GSS_STD, CWRP = OFF, CSS = CSS_ENH, AIVTDIS = AIVTDIS_DISABLE
#pragma config BSLIM = 1534
#pragma config FNOSC = PRIPLL, PLLMODE = PLL96DIV4, IESO = ON
#pragma config POSCMD = NONE, OSCIOFCN = OFF, SOSCSEL = ON, PLLSS = PLL_PRI, IOL1WAY = ON, FCKSM = CSECME
#pragma config WDTPS = PS8, FWPSA = PR128, FWDTEN = ON_SWDTEN, WINDIS = OFF, WDTWIN = PS50_0, WDTCMX = WDTCLK, WDTCLK = LPRC
#pragma config BOREN = NO_SLEEP, LPCFG = OFF, DNVPEN = ENABLE
#pragma config ICS = PGD2, JTAGEN = ON, BTSWP = OFF
#pragma config ALTCMPI = DISABLE, TMPRPIN = OFF, SOSCHP = ON, ALTVREF = ALTREFEN
#pragma config BTMODE = DUALPROT

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
