In short:

- **VHDL:** an architecture's constants and types may use its ports' attributes (`x'length`), and a port with no range (`x : in std_logic_vector`)
  has the width of what it is connected to.

In detail:

- **A VHDL architecture's constant, subtype or type that reads a port's attribute (#10259):** `constant N : integer := x'length;` was refused,
  "'x' is not declared": the ports are now elaborated before the declarations.
- **A VHDL port of an unconstrained array type (#10263)** was simulated and synthesized as one bit, with no message; it has the bounds of its
  actual. One associated bit by bit is refused with a message.
