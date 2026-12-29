/* The board's clock, set where every source sees it. */
#ifndef BOARD_H
#define BOARD_H
#pragma config FNOSC = PRIPLL, POSCMOD = HS
#pragma config FPLLIDIV = DIV_2, FPLLMUL = MUL_20, FPLLODIV = DIV_1
#pragma config FPBDIV = DIV_2, FWDTEN = OFF, FSOSCEN = OFF

unsigned next(void);
unsigned swap(unsigned word);     /* swap.S: the bytes of a word, the other way round */
#endif
