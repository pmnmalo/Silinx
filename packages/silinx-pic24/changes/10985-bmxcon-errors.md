In detail:

- **The PIC32's BMXCON: BMXERRDS and BMXERRIS at 0 turn off the bus errors of an address with no memory or device (#10985)**, for
  the program's data and its instructions (DS61115E, register 3-1): 0 read, a store lost, said once at each place for the data
  and once for the instructions. They were raised whatever BMXCON had. A store to the flash still raises one.
