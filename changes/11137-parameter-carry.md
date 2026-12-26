In short:

- **Verilog: a parameter with a range keeps the carry of its value** (`parameter [3:0] s = a + b` with 3-bit `a` and `b`). The simulation and the hardware had a wrong constant, with no message.

In detail:

- **The default of a parameter with a range or a type is computed as wide as the parameter (#11137):** `3'd4 + 3'd5` in a `[3:0]` is 9, not 1. One with neither takes the width of its value, as before.
