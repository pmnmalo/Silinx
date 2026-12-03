// Math: multiplication, division and modulo of 16, 32 and 64 bits (the multiplier's library, libgcc's helpers), float
// arithmetic, a CRC; the results kept in RAM so that nothing is folded away.
#include <msp430.h>
#include <stdint.h>

volatile int16_t a16 = -1234, b16 = 77;
volatile uint32_t a32 = 123456789UL, b32 = 4321;
volatile int64_t a64 = -98765432123LL, b64 = 1000003;
volatile float fa = 3.75f, fb = -0.125f;
volatile int32_t r[12];
volatile float rf[4];

static uint16_t crc16(const uint8_t *p, unsigned n)
{
    uint16_t crc = 0xFFFF;
    while (n--) {
        crc ^= *p++;
        for (int i = 0; i < 8; i++)
            crc = (crc & 1) ? (crc >> 1) ^ 0xA001 : crc >> 1;
    }
    return crc;
}

int main(void)
{
    static const uint8_t msg[] = "MSP430";
    WDTCTL = WDTPW | WDTHOLD;
    r[0] = a16 * b16;
    r[1] = a16 / b16;
    r[2] = a16 % b16;
    r[3] = a32 * b32;
    r[4] = a32 / b32;
    r[5] = a32 % b32;
    r[6] = (int32_t)(a64 * b64);
    r[7] = (int32_t)(a64 / b64);
    r[8] = (int32_t)(a64 % b64);
    r[9] = (int32_t)a16 * (int32_t)a32;
    r[10] = crc16(msg, sizeof msg - 1);
    r[11] = (int32_t)(fa * 1000.0f);
    rf[0] = fa + fb;
    rf[1] = fa * fb;
    rf[2] = fa / fb;
    rf[3] = (float)a16 / (float)b16;
    for (;;)
        ;
}
