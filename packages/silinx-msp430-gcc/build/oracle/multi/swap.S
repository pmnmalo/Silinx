; swap_add(a, b): b's bytes swapped, added to a (R12 = a, R13 = b, the result in R12)
#include <msp430.h>
        .text
        .global swap_add
        .type   swap_add, @function
swap_add:
        swpb    R13
        add     R13, R12
#if defined(__MSP430X__)
        reta
#else
        ret
#endif
        .size   swap_add, .-swap_add
