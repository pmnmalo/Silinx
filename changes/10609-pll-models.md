In short:

- **The MMCM of the 7-series boards and the PLL of the MachXO2 and MachXO3 simulate:** a design with its own MMCME2_BASE or
  EHXPLLJ runs in Simulate Behavioral Model, in VHDL and in Verilog.

In detail:

- **The PLLs' models (#10609):** functional, from the makers' guides, each output checked against their formulas and against the
  frequency nextpnr works out; what is not modelled is a warning. Tests: pll-models, pll-models-flow.
