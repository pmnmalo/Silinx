// Multi: a program of several files: C sources, a header, and an assembly routine (.S, through the preprocessor).
#include <msp430.h>
#include "counter.h"

extern unsigned swap_add(unsigned a, unsigned b);

volatile unsigned out;

int main(void)
{
    WDTCTL = WDTPW | WDTHOLD;
    struct counter c;
    counter_init(&c, 10);
    while (counter_step(&c))
        out = swap_add(out, c.value);
    for (;;)
        ;
}
