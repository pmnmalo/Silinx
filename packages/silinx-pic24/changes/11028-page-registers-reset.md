In short:

- A PIC24F program that uses the RAM above 0x7FFF before it sets DSRPAG and DSWPAG takes an address error trap, as on the device.

In detail:

- **DSRPAG and DSWPAG 0 after every reset (#11028):** the PIC24FJ1024GB610's, as DS30010074's table 4-4 has them (#6023 had made
  them 1, for a program whose trap came of another fault, corrected in #6025); the dsPIC33E's stay 1. A C program built with
  @silinx/xc16 0.1.2 that has an `__eds__` variable above 0x7FFF traps before `main`, as on the device: its start-up code does not
  set DSWPAG (#11034).
