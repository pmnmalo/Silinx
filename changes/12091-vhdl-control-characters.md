In short:

- **VHDL's `LF`, `CR`, `NUL` and the other control characters have their names: `report "one" & LF & "two";`.**

In detail:

- **The names of the control characters of VHDL's `character` are known (#12091)**: `NUL` to `USP`, `DEL`, and `C128` to `C159`, with `std.standard.`
  before them too, in Check Syntax, the simulation and the circuit, where each was `'lf' is not declared`. A signal, a state or a function
  of the design with such a name (`si`, `can`, `ack`) hides it, as before, and one that is not declared is
  still said so where a character does not go. `character'image(LF)` is `lf`, as the standard says, and
  VHDL-2008's `to_string` of a character is the character, with no quotes. Test: vhdl-control-characters.
