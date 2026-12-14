In short:

- **Numato Elbert V2:** header P5's IO_P5[1] and IO_P5[7] (P123, P140), input-only pins of its XC3S50A, are an input
  resource of their own, `io_p5_in`; `io_p5` keeps its six bidirectional pins.

In detail:

- **The Elbert V2's input-only header pins (#8216):** `core/boards.js` splits header P5 into `io_p5` (P125, P127, P126,
  P131, P91, P142: inout) and `io_p5_in` (P123, P140: in, `IP_0/VREF_0` and `IP_0` of the XC3S50A TQ144), so no output is
  constrained on them; its drawing's pads (core/board-chip-other.js) where they were. Every Spartan-3 board's pins checked:
  none of an output or inout on an input-only pad.
