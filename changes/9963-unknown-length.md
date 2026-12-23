In short:

- **VHDL: `'0' & c(k downto 0)`, `not c(k downto 0)` or a sum with such a slice**, `k` a signal, compared or extended, took the
  whole vector's length and gave a wrong value. Silinx 16.0.3 has the fault.

In detail:

- **What is made of a slice whose length is known at run time only (#9963)** has its own length: `not`, `-`, `abs`, the shifts,
  the bitwise and arithmetic operators, a concatenation (`x(k + 1 downto 0) <= a & c(k downto 0)` had `a` at the wrong bit) and
  the casts (`signed(c(k downto 0))` has the sign of the slice's own first bit), in the simulation, the synthesis and View C Model.
- **A rotation of such a slice (#9963)** is refused, with its line: "'rotate_left' of a slice whose length is known at run
  time only is not supported (give the slice bounds a constant apart)".
