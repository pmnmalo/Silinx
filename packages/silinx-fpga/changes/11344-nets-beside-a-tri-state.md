In short:

- **A netlist with a net driven twice is refused beside a tri-state too**: only a net that a tri-state may drive goes on with Yosys's warning.

In detail:

- **The netlist's check looks at each net (#11344):** in a design with a tri-state, `runFlow` stops with "synthesis failed: the net '<n>' of the netlist is driven twice, by no tri-state: the netlist is not the design's" when a net that none can drive has two drivers (`src/net-drivers.js`); any tri-state, an inout or the `?` of a `casez` turned the check off for the whole design.
