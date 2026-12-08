/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 11 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = OFF, BSS = BSS_OFF, BSEN = OFF, GWRP = OFF, GSS = GSS_OFF, CWRP = OFF, CSS = CSS_ENH, AIVTDIS = AIVTDIS_DISABLE
#pragma config BSLIM = 5622
#pragma config FNOSC = PRIPLL, PLLMODE = DISABLED, IESO = ON
#pragma config POSCMD = NONE, OSCIOFCN = OFF, SOSCSEL = ON, PLLSS = PLL_PRI, IOL1WAY = ON, FCKSM = CSDCMD
#pragma config WDTPS = PS2048, FWPSA = PR128, FWDTEN = ON, WINDIS = OFF, WDTWIN = PS50_0, WDTCMX = WDTCLK, WDTCLK = LPRC
#pragma config BOREN = ON, LPCFG = OFF, DNVPEN = ENABLE
#pragma config ICS = PGD2, JTAGEN = ON, BTSWP = OFF
#pragma config ALTCMPI = DISABLE, TMPRPIN = OFF, SOSCHP = ON, ALTVREF = ALTREFEN
#pragma config BTMODE = SINGLE

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
