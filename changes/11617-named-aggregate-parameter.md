In short:

- **VHDL**: a function's or a procedure's parameter with no range takes an aggregate with named choices.

In detail:

- **VHDL: an aggregate with named choices is taken by a parameter with no range (#11617):** `f((3 => '1', 2 => '0'))`, x a `std_logic_vector`, was refused, "cannot determine the type of the aggregate", where a positional one was taken. Its bounds are its choices', `2 to 3`, as IEEE 1076 and GHDL have them, and those of `std_logic_vector'(3 => '1', 2 => '0')` too, which was numbered from 0. In both, an index between the choices with no element, which the qualified one took as 0, and a mix of positional and named elements are errors. Test: aggregate-choices.
