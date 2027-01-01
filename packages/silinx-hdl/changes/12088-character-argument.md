In detail:

- **VHDL: a character literal given to a subprogram's `character` parameter (#12088):** `slv('A')` was given 0, in the simulation and in the circuit, with no message. It has the parameter's type now, `character` or an enumeration of the design; `character'('A')`, and a literal given to a generic or a port, too.
