In detail:

- **The bits of a Verilog net that no driver can write (#10896)** are `z` in the simulator, not `x`, when other bits of the net have a driver; a module's own net port the same.
