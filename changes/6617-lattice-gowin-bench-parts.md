In short:

- The iCEBreaker, the ULX3S, the STEP-MXO2, the MachXO3LF Starter Kit and the Tang Nano 9K are boards of the Circuit
  editor's Parts panel, each the bare board with its headers' pins.

In detail:

- **The Lattice and Gowin boards bench parts (#6617, step 3 of #6590, the bench-only design #6431):** the Circuit editor's
  Boards have the 1BitSquared iCEBreaker, the Radiona ULX3S, the STEP-MXO2, the Lattice MachXO3LF Starter Kit and the
  Sipeed Tang Nano 9K, each the board alone as the Board Emulator draws it (its breadboard kit not drawn: it stays the
  board's description's, for the System's emulation), loaded when first drawn. Their headers' pins, each its FPGA pin:
  the iCEBreaker's PMOD1A and PMOD1B (P1A1…, P1B1…; PMOD2 holds the snap-off part), the ULX3S's J1 (GP0…GP13, GN0…GN13,
  its constraints file's sites; its supplies and J2 drawn, not pins), the STEP-MXO2's DIP-40 rows P1 and P2, the MachXO3LF
  Starter Kit's J6 and J8 pins whose balls its user guide gives, the Tang Nano 9K's J7 and J6. The header tables move
  from the emulators to `core/circuit-boards.js`; the emulators' drawings are split into the board's (`icebreakerArt`,
  `ulx3sArt`, `stepMxo2Art`, `machxo3SkArt`, `tangnano9kArt`, and their places) and their kits', their headers on the
  circuit's grid. Placed on a System's bench, each is an FPGA node of its board (`edit_circuit` too), and an old System
  project with one of them now moves onto a bench.
