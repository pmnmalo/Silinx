In short:

- The Spartan-3E's timing counts an output pad by its I/O standard, drive and slew, and an input by its standard: a 2 mA output
  was up to 4.8 ns too short, an LVCMOS18 input up to 1.4 ns.

In detail:

- **The pads by standard, drive and slew (#10164):** Tioop of LVCMOS33, LVTTL and LVCMOS25 at each drive, SLOW and FAST, and Tiopi of
  LVTTL, LVCMOS18, LVCMOS15 and LVCMOS12, trce's own (timing.js, `padDelays` in timing-arcs.js). Every pad had the delays of 12 mA,
  SLOW, and every standard but LVCMOS33 those of LVCMOS25. Checked on six routed designs, one of them in no fit. No minimum
  period changes. Test: s3e-pads-trce.
- **The hold into a block RAM (#10164):** a margin of its own for the address, the data, the write enable and the set / reset; it was 0
  for all: up to 0.9 ns too long for the write enable, and too short for an address or a data input.
