In short:

- **A module's `inout` connected to a concatenation** (`pad u (a, en, q, {y[3], y[0]});`), or to a VHDL port map by elements (`io(1) => y(3)`), sees in the
  simulation what drives those nets outside the module: it read `x`, with no message.

In detail:

- **An `inout` on a concatenation in the simulation (#10881):** it is connected both ways, part by part, as one bit or a slice of a bus is, in Verilog, in VHDL's
  port maps by elements and by slices, and in an array of instances. The check on a net driven twice looks only at what drives that net's own bit of the port.
