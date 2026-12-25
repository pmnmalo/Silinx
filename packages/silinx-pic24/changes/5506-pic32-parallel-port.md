In detail:

- **The PIC32MX360F512L's parallel master port (#5506):** as a master, on its pins cycle by cycle: 8 and 16 bits of data, separate
  strobes or a direction and an enable, the chip selects, the wait states, the address multiplexed on the data's pins and its
  latches, the steps of the address, BUSY and the interrupt (`pmp`). The slave modes are not emulated, said.
