In short:

- **VHDL: `resize("110", 5)`, `shift_right("110", 1)`, `"110" / 2`** and the like, of literals alone, are a `signed`'s where a `signed` is wanted: they
  were worked out as an `unsigned`'s, with no message.

In detail:

- **VHDL: `numeric_std`'s functions and operators of literals alone (#12049)** are of the type wanted: assigned, the other operand's, a parameter's, a
  field's or a function's result. `abs "110"` and `-"110"` are a `signed`'s. In a report's message, `f(resize("110", 5))` no longer stops the simulation with
  an internal error.
