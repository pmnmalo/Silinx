#ifndef COUNTER_H
#define COUNTER_H

struct counter {
    unsigned value, limit;
};

void counter_init(struct counter *c, unsigned limit);
int counter_step(struct counter *c);

#endif
