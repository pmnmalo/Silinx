In short:

- **A VHDL `case` that does not cover every value of its expression is now an error, as in ISE**: `"00"`, `"01"`, `"10"` and `"11"` are not
  all the values of a `std_logic_vector(1 downto 0)`. A design that passed may be refused: add `when others`.

In detail:

- **A VHDL `case` that misses values (#11789):** with no `others`, an error at its line that names the values missing when they are
  few, in Check Syntax, a simulation's start, the synthesis, the labs, the grader and the MCP server. It had been a warning, or nothing. An
  object's subtype counts (`integer range 0 to 5`); another expression has the whole of its type. One that has them all,
  a `bit_vector`'s four or an integer's whole range, is no longer warned of as without `when others`.
