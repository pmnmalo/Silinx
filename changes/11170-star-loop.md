In short:

- Verilog: two `always @*` blocks may use the same `integer` for their loops; the simulation stopped at 0 ns with a delta cycle limit.

In detail:

- **Verilog's `@*` does not wait for a loop's own variable (#11170),** as Icarus Verilog and Verilator do. With one `integer i` for the loops of two blocks, each block woke the other for ever. A variable that the block reads outside its loop is waited for as before.
