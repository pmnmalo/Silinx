In short:

- **A flip-flop with a preset or a set and no `INIT` powers up at 1 on the 7-series and the Zynq-7000**; the bitstream had 0.

In detail:

- **`INIT` not written, on the 7-series (#11740):** the netlist given to nextpnr has the 1 of each `FDPE` and `FDSE` whose `INIT`
  is missing or unknown (`xc7HighStarts`).
