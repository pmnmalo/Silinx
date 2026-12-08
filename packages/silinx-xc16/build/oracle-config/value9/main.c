/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 9 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = OFF, BSS = BSS_STD, BSEN = OFF, GWRP = OFF, GSS = GSS_STD, CWRP = OFF, CSS = CSS_HI, AIVTDIS = AIVTDIS_ENABLE
#pragma config BSLIM = 4600
#pragma config FNOSC = FRCPLL, PLLMODE = PLL6X, IESO = ON
#pragma config POSCMD = XT, OSCIOFCN = OFF, SOSCSEL = ON, PLLSS = PLL_PRI, IOL1WAY = ON, FCKSM = CSECME
#pragma config WDTPS = PS512, FWPSA = PR128, FWDTEN = ON_SWDTEN, WINDIS = OFF, WDTWIN = PS75_0, WDTCMX = WDTCLK, WDTCLK = SOSC
#pragma config BOREN = NO_SLEEP, LPCFG = OFF, DNVPEN = ENABLE
#pragma config ICS = PGD3, JTAGEN = ON, BTSWP = OFF
#pragma config ALTCMPI = DISABLE, TMPRPIN = OFF, SOSCHP = ON, ALTVREF = ALTREFEN
#pragma config BTMODE = DUALPROT

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
