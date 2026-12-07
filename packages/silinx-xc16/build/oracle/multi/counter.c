/* @silinx/xc16's oracle (#7812): the counter, its value kept in this file */
#include "counter.h"

static unsigned int value = 0x0100;

void counter_step(void) { value += 0x0101; }

unsigned int counter_value(void) { return value; }
