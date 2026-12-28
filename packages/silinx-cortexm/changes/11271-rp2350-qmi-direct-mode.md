In detail:

- **The RP2350's QMI in direct mode (#11271):** DIRECT_CSR, DIRECT_TX and DIRECT_RX modelled (`src/rp2350-qmi.js`), with
  their FIFOs, a transfer's time at CLKDIV and the flash's answers to its status registers, their write enable and its
  JEDEC ID; another command, an erase or a program sent this way too, is said, answers 0xFF and changes nothing, never
  busy (the boot ROM's functions, which MicroPython and CircuitPython call, write the flash as before). They only
  kept what was written, so a firmware that runs the Pico SDK's flash start-up (boot2_w25q080) waited there for ever
  for TXEMPTY: CircuitPython 11 did. The flash's chip select (`GPIO_QSPI_SS_STATUS`) reads driven and high, as with no
  read of the flash under way: CircuitPython 11 waits for that too.
