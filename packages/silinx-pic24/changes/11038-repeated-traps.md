In short:

- A trap or a reset that a PIC24's or a dsPIC33's program repeats is said once, then with its count.

In detail:

- **A repeated trap or reset (#11038):** said the first time, then at the 10th, the 100th, the 1000th…, with its count, where each one
  added a line (thousands in a tenth of a second for a program that traps at its start). Two different ones are counted apart.
- **A trap for DSRPAG or DSWPAG at 0 (#11038)** says to set it to the variable's page first.
