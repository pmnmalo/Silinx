#include "counter.h"

void counter_init(struct counter *c, unsigned limit)
{
    c->value = 0;
    c->limit = limit;
}

int counter_step(struct counter *c)
{
    if (c->value >= c->limit)
        return 0;
    c->value++;
    return 1;
}
