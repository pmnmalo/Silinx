// #7069's fixture: a PIC24 C program's globals and lines (Silinx's tests: test/pic24-c-debug.test.js)
#include <xc.h>
#include <stdint.h>

uint8_t count8;
uint16_t count16 = 7;
int32_t total;
volatile uint8_t flag;

static void bump(uint8_t n)
{
    count8 += n;
    count16 += 2;
    total -= n;
}

int main(void)
{
    TRISA = 0;
    for (;;) {
        bump(3);
        flag = !flag;
        LATA = count8;
    }
    return 0;
}
