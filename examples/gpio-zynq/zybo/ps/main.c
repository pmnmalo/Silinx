/* The processing system's program of the gpio-zynq example (Silinx, #9245): bare metal on the Cortex-A9 of Digilent
 * Zybo Z7, after Silinx's ps7_init (its clocks, its MIO, the PL's level shifters). Its GPIO's bank 2 reaches the PL's
 * pins over EMIO, each line on a pin the device's Properties give: line 0 on LD0, line 1 on SW0. LD0 follows SW0. */
#include <stdint.h>

#define REG(a) (*(volatile uint32_t *)(a))

/* the GPIO's bank 2 (EMIO lines 0 to 31) */
#define GPIO_DATA_2    REG(0xE000A048)   /* the outputs */
#define GPIO_DATA_2_RO REG(0xE000A068)   /* the inputs */
#define GPIO_DIRM_2    REG(0xE000A284)
#define GPIO_OEN_2     REG(0xE000A288)
#define LED (1u << 0)                    /* EMIO line 0: LD0 */
#define SW  (1u << 1)                    /* EMIO line 1: SW0 */

int main(void) {
  GPIO_DIRM_2 = LED;           /* the LED an output, the switch an input */
  GPIO_OEN_2 = LED;
  for (;;) {
    if (GPIO_DATA_2_RO & SW) GPIO_DATA_2 |= LED;
    else GPIO_DATA_2 &= ~LED;
  }
}
