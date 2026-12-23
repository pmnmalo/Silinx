In detail:

- **An STM32's software reset resets the whole part (#10223):** a program that resets itself (`NVIC_SystemReset`) finds its
  peripherals, clocks and pins at their reset values, where only the core was reset. RCC_CSR's reset flags are kept, with
  SFTRSTF and PINRSTF set, and so are the Backup domain (RCC_BDCR, the F401's PWR_CSR BRE), DBGMCU_CR and the SRAM. AIRCR's
  VECTRESET still resets the core alone. A part says what its system reset does in `systemReset()`, called by the core. The
  F401's PWR_CR reads its reset value, 0x8000.
