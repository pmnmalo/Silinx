In short:

- A circuit's chips no longer show as rows of the Design pane when its description has more than one line (the
  lock-circuit example's synchroniser and its 74175).

In detail:

- **A circuit's HDL known by its header, its description of several lines too (#6315):** core/circuit-modules.js read
  a circuit's generated HDL as the circuit's only when its description was one line; one of several lines (its others
  indented) left its ICs' modules the project's, a row of the Design pane each (lock-circuit's `u_u1 -
  sync_sn74ls175 (sync.vhd)`, in a design and simulation project too). Tests: circuit-modules (the example's header;
  a description of three lines, in VHDL and Verilog; not a circuit's), the UI test design-file-rows (lock-circuit's
  Design pane).
