In short:

- A warning when a combinational block reads a variable before it assigns it: the simulation and the circuit differ there.

In detail:

- **A variable that a combinational block reads before it assigns it has a warning (#12165)**, in Check Syntax and in synthesis, in Verilog and in VHDL:
  in `always @* begin q = x; x = a; end` the simulation gives `q` the value of the block's run before, and the circuit the new one. Nothing said so.
  None where a latch is warned of, nor in a clocked block, nor for a task's own variable, which starts afresh at each call. The circuit does not change.
