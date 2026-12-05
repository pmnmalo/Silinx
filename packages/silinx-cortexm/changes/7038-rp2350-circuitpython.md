In detail:

- **The RP2350 for CircuitPython (#7038, phase 5):** GPIO_HI_IN's QSPI_CSn high (BOOTSEL not pressed: SIO and the GPIO
  coprocessor), the XIP cache's maintenance writes (0x18000000) taken, POWMAN's password read from the bus's data
  (its atomic aliases too).
- **LR as a register of LDA, LDAEX, STLEX and TT (#7209):** only SP and PC refused, as ARMv8-M says; GCC's
  `ldaexb lr, [r3]` was an undefined instruction.
