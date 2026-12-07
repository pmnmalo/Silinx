/* @silinx/xc16's oracle (#7812): a counter in a file of its own, a byte swap in assembly */
#ifndef COUNTER_H
#define COUNTER_H
void counter_step(void);
unsigned int counter_value(void);
unsigned int swap_bytes(unsigned int v);   /* swap.s */
#endif
