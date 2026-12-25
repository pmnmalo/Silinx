In short:

- **The bits of a Verilog net that nothing drives** read `z` in the simulation, as the language says, when other bits of the net are driven (`wire [3:0] y; assign y[0] = a;` is `zzz0`):
  they read `x`.

In detail:

- **A net driven in part (#10896):** each bit starts at `x` when a driver may write it and at `z` when none can, for assignments, instances' outputs and `inout`s, on a bit, a
  slice or a concatenation; a variable's bits that nothing writes stay `x`.
