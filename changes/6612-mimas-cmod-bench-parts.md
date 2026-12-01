In short:

- The Mimas V2 and the Cmod S6 are boards of the Circuit editor's Parts panel: a System's FPGA boards on its bench.

In detail:

- **The Mimas V2 and the Cmod S6 bench parts (#6612, step 3 of #6590, the bench-only design #6431):** the Circuit editor's
  Boards have the Numato Mimas V2 and the Digilent Cmod S6, each drawn as the Board Emulator draws it (`mimasV2Art` /
  `mimasV2Places`, `cmodS6Art` / `cmodS6Places`), loaded when first drawn, with no pins: the Mimas V2's headers P6..P9 and
  the Cmod S6's DIP pins are drawn, their pins not placed by their descriptions. Placed on a System's bench, each is an
  FPGA node of its board (`edit_circuit` too), and an old System project with one of them now moves onto a bench.
