In detail:

- **The RA4M1's start and flash cache (#10124):** `createRa4m1({ start })` and `Ra4m1Node`'s `start`: a program whose
  vector table is after a bootloader (the Uno R4's, at 0x4000), entered there at each reset, the bootloader not run. The
  flash cache's registers (FCACHEE, FCACHEIV).
- **The RA4M1's software reset (#10124):** AIRCR's SYSRESETREQ resets the clocks, ports, interrupt links and UARTs. As the
  manual says, RSTSR0 to RSTSR2's flags are kept, with SWRF set, and so are the sub-clock's and LOCO's registers, the AGTs'
  and the SRAM. An AGT on LOCO or the sub-clock counts on with its module stopped,
  and a change of the core's clock adds it no count.
