In short:

- SSim shows a SystemVerilog test bench's strings, queues and associative arrays as text (`"hi"`, `'{3, 4}`), in its
  Objects panel, its waves and `show value`; the MCP's `simulate` returns them and the VCD writes them.

In detail:

- **SystemVerilog's strings, queues and associative arrays in the waves (#8782, phase 1 of #8664):** recorded as they
  change and shown as text in SSim, the MCP's `simulate` signals and the VCD (as `string` variables). Two fixes on the
  way: an element write of a queue or a dynamic array changed the values already recorded, and an associative array
  rewritten with the same value counted as a change.
