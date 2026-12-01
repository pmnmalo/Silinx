In short:

- The Nexys3 and the Atlys are boards of the Circuit editor's Parts panel: a System's FPGA boards on its bench.

In detail:

- **The Digilent Spartan-6 boards bench parts (#6607, step 3 of #6590, the bench-only design #6431):** the Circuit editor's
  Boards have the Digilent Nexys3 and Atlys, each drawn as the Board Emulator draws it (its LEDs, switches, buttons and
  digits where they are; the Atlys's RESET red), loaded when first drawn. Their Pmods' pins are the part's, each its
  package pin: the Nexys3's JA..JD along its top edge, the Atlys's one Pmod (JA, its silkscreen's JB) along its bottom
  edge. Placed on a System's bench, each is an FPGA node of its board (`edit_circuit` too), and an old System project with
  one of them now moves onto a bench. The Board Emulator's drawings put their Pmods' pins on the same grid; their parts'
  places are the layouts' (`nexys3Places`, `atlysPlaces`). The Mimas V2 (its headers' pinout), the Cmod S6 (its DIP
  pins) and the Edge Spartan-6 (no drawing yet) are left for later.
