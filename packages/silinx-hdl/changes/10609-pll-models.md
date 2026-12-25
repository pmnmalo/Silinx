In short:

- **The 7-series' MMCME2_BASE and the MachXO2's and MachXO3's EHXPLLJ simulate,** instantiated in a design, in VHDL and in
  Verilog.

In detail:

- **The PLLs' models (#10609):** src/unisim-mmcm.js (the MMCME2_BASE, written from AMD's UG472) and src/machxo-prims.js (the
  EHXPLLJ, from Lattice's FPGA-TN-02058; `library machxo2`, `machxo3l`, `machxo3lf`), what they share in src/pll-model.js: the
  outputs' frequencies, phases and duty cycles, the lock (lost when the input clock stops or changes), the resets. What is not
  modelled (fractional-N, dynamic phase, the dividers' bypass and cascade, the WISHBONE port…), a generic out of the guide's
  range and a feedback that is not the PLL's are warnings. The VCO's range by speed grade is not checked. `toVerilog` keeps an
  EHXPLLJ as the MachXO's cell.
