In short:

- The Basys 3, the Nexys A7 and the Arty Z7 are boards of the Circuit editor's Parts panel: a System's FPGA boards on its bench.

In detail:

- **The Digilent 7-series boards bench parts (#6602, step 3 of #6590, the bench-only design #6431):** the Circuit editor's
  Boards have the Digilent Basys 3, Nexys A7 and Arty Z7, each drawn as the Board Emulator draws it (its LEDs, switches,
  buttons and digits where they are; the Nexys A7's CPU RESET red), loaded when first drawn. Their Pmods' pins are the
  part's, each its package pin: the Basys 3's JA and JXADC on its left edge, JB and JC on its right edge; the Nexys A7's
  JA and JB on its right edge (its JXADC drawn, not in its description), JD and JC on its left edge; the Arty Z7's JA and
  JB along its top edge. Placed on a System's bench, each is an FPGA node of its board (`edit_circuit` too), and an old
  System project with one of them now moves onto a bench. The Board Emulator's drawings put their Pmods' pins on the same
  grid (`core/circuit-boards.js` `pmodPlace`); their parts' places are the layouts' (`basys3Places`, `nexysA7Places`,
  `artyZ7Places`).
