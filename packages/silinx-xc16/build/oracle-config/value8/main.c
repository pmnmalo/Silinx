/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 8 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = STNDRD, BSEN = ON, GWRP = ON, GSS = STNDRD, CWRP = ON, CSS = HIGH, AIVTDIS = ON
#pragma config BSLIM = 4089
#pragma config FNOSC = FRC, PLLMODE = PLL4X, IESO = OFF
#pragma config POSCMD = EC, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSDCMD
#pragma config WDTPS = PS256, FWPSA = PR32, FWDTEN = NOSLP, WINDIS = ON, WDTWIN = WIN75, WDTCMX = LPRC, WDTCLK = SYSCLK
#pragma config BOREN = SWC, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = NONE, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = SINGLE

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
