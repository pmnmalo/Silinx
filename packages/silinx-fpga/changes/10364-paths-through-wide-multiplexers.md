In short:

- The slowest paths' stages through a Spartan-3E slice's wide multiplexers are traced back to their source, and a LUT's source is
  looked for up to twelve cells on.

In detail:

- **Paths through the F5 and F6 multiplexers (#10364):** `stageCells` takes the pin the path enters the instance by: the F5MUX takes both
  LUTs and leaves by X, and the F LUT may be a constant in no netlist. A register set up through one is named in the paths between registers
  (pong had 64 points, 24 of them registers named twice). Test: timing-paths.
- **A LUT with no source of its own (#10364):** its block looked for up to twelve cells on, not four; past the fourth never out of a register
  or a memory. Of the twelve examples' cells on the Basys2-250, 135 had none, now 0; none found before changes. Test: timing-paths.
