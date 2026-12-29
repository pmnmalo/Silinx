In detail:

- **An instantiated `TRELLIS_IO` (#10788)**: `toVerilog` leaves out its `IOLDO` and `IOLTO`, the routed design's alone, when the design leaves them open: Yosys's cell has no such ports.
