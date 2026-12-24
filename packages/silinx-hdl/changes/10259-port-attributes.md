In detail:

- **A VHDL architecture's declarations read its ports' attributes (#10259):** the ports are elaborated before the constants and the types
  (`constant N : integer := x'length;` was refused).
- **A VHDL port of an unconstrained array type (#10263)** has the bounds of its actual, or of its default when it is open; it was one bit.
