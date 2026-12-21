In detail:

- **The Cyclone V's altera_pll (#9219):** src/intel-prims.js, a simulation model of Quartus Prime's generic PLL (its
  outputs at the frequencies of its `output_clock_frequencyN` parameters, locked at the reference's third rising edge with
  `rst` low), added by primitiveSources (through lattice-libs.js) to a design that uses `library altera_lnsim` or instantiates
  `altera_pll`; synthesis keeps it as a black box with Intel's lower-case names (its parameters and ports), as Yosys's
  synth_intel_alm takes it.
