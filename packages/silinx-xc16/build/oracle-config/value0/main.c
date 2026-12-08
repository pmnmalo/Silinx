/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): every setting's value number 0 (of each one's values in turn) */
#include <xc.h>

#pragma config BWRP = ON, BSS = HIGH, BSEN = ON, GWRP = ON, GSS = HIGH, CWRP = ON, CSS = HIGH, AIVTDIS = ON
#pragma config BSLIM = 1
#pragma config FNOSC = FRC, PLLMODE = PLL96DIV1, IESO = OFF
#pragma config POSCMD = EC, OSCIOFCN = ON, SOSCSEL = OFF, PLLSS = PLL_FRC, IOL1WAY = OFF, FCKSM = CSECME
#pragma config WDTPS = PS1, FWPSA = PR32, FWDTEN = OFF, WINDIS = ON, WDTWIN = WIN75, WDTCMX = LPRC, WDTCLK = SYSCLK
#pragma config BOREN = OFF, LPCFG = ON, DNVPEN = DISABLE
#pragma config ICS = NONE, JTAGEN = OFF, BTSWP = ON
#pragma config ALTCMPI = ENABLE, TMPRPIN = ON, SOSCHP = OFF, ALTVREF = ALTVREFDIS
#pragma config BTMODE = DUALPROT

int main(void) {
  TRISA = 0;
  LATA = 0xa5;
  for (;;) { }
}
