In short:

- **A netlist with a net driven twice is refused**: in a design with no tri-state, Yosys's "multiple conflicting drivers" stops the
  synthesis with the net's name. Drive the net in one place only.

In detail:

- **A net of the netlist driven twice (#10415):** `runFlow` stops with "synthesis failed: the net '<n>' of the netlist is driven twice,
  in a design with no tri-state: the netlist is not the design's" and writes no file (`src/net-drivers.js`); it kept the warning and
  went on. A design with a tri-state, an inout or a primitive with an output enable goes on as before.
