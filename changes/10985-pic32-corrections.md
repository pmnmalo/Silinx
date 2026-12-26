In detail:

- **Three corrections of the PIC32's emulator, found by comparing it with MPLAB X's simulator and settled by the family manual:**
  a program writes Config's KU field (#10983); it clears AD1CON1's DONE and cannot set it (#10984); BMXCON's BMXERRDS and
  BMXERRIS at 0 turn off the bus errors of an address with nothing there, said in English and Portuguese (#10985).
