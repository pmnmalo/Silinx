In short:

- **Try it no longer says a connector in use is not emulated:** a Pmod with a cable or a part of the bench on it is left out
  of the "not emulated" list; one used only in part is named by its other pins.

In detail:

- **A connector on a wire of the run is emulated (#10218):** an FPGA board's line at Try it, and `try_it`'s `notes`, listed
  `ja` though a cable's bytes arrived through it, or a Pmod AD1's of the bench's circuit. The parts of the board
  whose ports a cable's wire or the bench's circuit's joins are left out; a connector with only some of its ports wired
  is named by the pins that are not (`JA3`).
