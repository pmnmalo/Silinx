In short:

- **VHDL functions with a slice of variable bounds:** a function that returns `v(n downto 0)`, `n` a parameter, or uses one
  inside, took one bit of it whatever `n` was, in the simulation and on the board, mostly with no message. Silinx 16.0.3
  has the fault.

In detail:

- **A function's slices whose bounds are its parameters (#10547):** `return v(n downto 0)`, `r(n downto 0) := v(n downto 0)`,
  `to_integer(unsigned(v(n downto 0)))` and the like took the slice's length with the parameter at its initial value, 0. They
  now have their own length, and the function's result has the length of what it returns, for its caller's comparisons,
  concatenations and conversions; a constant argument gives it a constant one. In the simulator, the synthesis and View C
  Model.
