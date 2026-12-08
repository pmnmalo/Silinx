/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 1 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = OFF, BSS = BSS_HI, BSEN = OFF, GWRP = OFF, GSS = GSS_HI, CWRP = OFF, CSS = CSS_HI, AIVTDIS = AIVTDIS_ENABLE
#pragma config BSLIM = 512
#pragma config FNOSC = FRCPLL, PLLMODE = PLL96DIV2, IESO = ON
#pragma config POSCMD = XT, OSCIOFCN = OFF, SOSCSEL = ON, PLLSS = PLL_PRI, IOL1WAY = ON, FCKSM = CSECMD
#pragma config WDTPS = PS2, FWPSA = PR128, FWDTEN = ON_DIS_SLEEP, WINDIS = OFF, WDTWIN = PS75_0, WDTCMX = WDTCLK, WDTCLK = SOSC
#pragma config BOREN = SBOREN, LPCFG = OFF, DNVPEN = ENABLE
#pragma config ICS = PGD3, JTAGEN = ON, BTSWP = OFF
#pragma config ALTCMPI = DISABLE, TMPRPIN = OFF, SOSCHP = ON, ALTVREF = ALTREFEN
#pragma config BTMODE = DUAL

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
