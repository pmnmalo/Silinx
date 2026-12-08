/* Silinx's <libpic30.h> (@silinx/xc16, #5938): XC16's delays, the same names and timing (Silinx's own libpic30.a).
   __delay32(cycles): max(cycles, 12) instruction cycles, the call's included. __delay_ms(d) and __delay_us(d): d
   milliseconds or microseconds of the instruction clock FCY (in Hz), which the program defines before it includes this
   header (#define FCY 2000000UL: the FRC's 4 MHz / 2 with no configuration word). */
#ifndef _LIBPIC30_H
#define _LIBPIC30_H

#ifdef __cplusplus
extern "C" {
#endif

extern void __delay32(unsigned long cycles);

#define __delay_ms(d) { __delay32((unsigned long) (((unsigned long long) (d)) * (FCY) / 1000ULL)); }
#define __delay_us(d) { __delay32((unsigned long) (((unsigned long long) (d)) * (FCY) / 1000000ULL)); }

#ifdef __cplusplus
}
#endif

#endif
