In short:

- An STM32 program that resets itself starts again with its peripherals and pins as after a reset.

In detail:

- **An STM32's software reset resets the whole part (#10223):** a program that resets itself (`NVIC_SystemReset`) finds its
  peripherals, clocks and pins at their reset values, where only the core was reset. RCC_CSR's reset flags are kept, with
  SFTRSTF and PINRSTF set, and so are the Backup domain (RCC_BDCR, the F401's PWR_CSR BRE), DBGMCU_CR and the SRAM. A probe's
  reset does the same, by AIRCR or by NRST. The F401's PWR_CR reads its reset value, 0x8000.
