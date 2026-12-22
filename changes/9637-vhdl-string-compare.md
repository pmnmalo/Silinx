In short:

- In VHDL, a string or a string generic compared with a literal such as `"X1"` or `"10"` is now compared as text.

In detail:

- **A VHDL string compared with a literal of std_logic characters (#9637):** `if s = "10"` was false for the string
  `"10"`, the literal taken as a logic vector; also inside a function or a procedure given such a literal. It is compared
  as text now, in the simulation and in the elaboration of a generic.
