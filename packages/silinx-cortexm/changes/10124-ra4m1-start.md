In detail:

- **The RA4M1's start and flash cache (#10124):** `createRa4m1({ start })` and `Ra4m1Node`'s `start`: a program whose
  vector table is after a bootloader (the Uno R4's, at 0x4000), entered there at each reset, the bootloader not run. A
  reset the program asks for (SYSRESETREQ) resets the peripherals too. The flash cache's registers (FCACHEE, FCACHEIV).
