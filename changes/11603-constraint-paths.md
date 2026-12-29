In short:

- **Constraints**: a UCF, PCF or LPF names an instance or a net inside the design by its path, `u1/x`, as ISE does. An `INST` that names nothing is now said.
- **Constraints**: a UCF's `INST … IOB = TRUE` on a register that a process makes, ignored until now, is applied: a design that has one may be placed differently.

In detail:

- **The path of an instance or a net in a constraints file (#11603):** `INST "u1/dcm" LOC = "DCM_X0Y0"` and `INST "u1/f" IOB = TRUE`, ISE's spelling, were not applied and nothing was said: only the netlist's own name, `u1_dcm`, was found. A
  `PERIOD` on `u1/clk2`, a PCF's `set_frequency` and an LPF's `FREQUENCY NET` found only `u1.clk2`. The three spellings now find the same one, a register that a process makes is found by its signal's name (`s`, `u1/s`, `cnt_3`), as in ISE, and an `INST` that names nothing is a warning with its statement. Test: constraint-paths.
