In detail:

- **The PIC32MX's open differences from MPLAB X's simulator (#10986):** five are the simulator's, by Microchip's and MIPS's
  manuals, the emulator as it was: SWL's bytes at offsets 2 and 3, a load at address 0 (a bus error), the register of a load that
  raises a bus error (kept), PRId and Debug's version. A second SC with no LL is not defined. MIPS16e's NEG, Config3's ITL
  and the timings stay open.
