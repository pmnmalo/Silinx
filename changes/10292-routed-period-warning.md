In short:

- **C synthesis: a pipelined loop that will miss its clock is said to:** View C Synthesis Report warns of a pipelined loop
  whose longest path, once placed and routed, is over the board's clock, as a `float` addition's at 100 MHz.

In detail:

- **Silinx HLS: a pipelined loop's period once placed and routed (#10292):** its longest path counted in LUTs, carry chains,
  multiplier blocks and their wires, with delays fitted to designs routed on the Artix-7 (nextpnr's estimate) and on the
  Spartan-3E (Silinx's timing analysis), and a warning of View C Synthesis Report when it is over the clock; it takes the
  place, on these devices, of the warning by the schedule's own delays, which said it of a loop that meets its clock. No
  HDL, schedule or cycle count changes.
