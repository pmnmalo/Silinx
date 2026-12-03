// Text: newlib's string and formatted output (snprintf, nano's formatted I/O), a table of strings in flash.
#include <msp430.h>
#include <stdio.h>
#include <string.h>

static const char *const names[] = { "red", "green", "blue" };
char line[48];
volatile size_t len;

int main(void)
{
    WDTCTL = WDTPW | WDTHOLD;
    for (unsigned i = 0; i < 3; i++) {
        snprintf(line, sizeof line, "%u:%s=%d/%x", i, names[i], -(int)(i * 7), 0xBEEFu >> i);
        len += strlen(line);
    }
    for (;;)
        ;
}
