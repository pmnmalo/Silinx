In detail:

- **VHDL slices of a run-time length as operands (#9963):** the elaborated node of what is made of one has the result's length
  (`len`) and is cut to it, zeros or copies of its sign past it; a rotation is an `ElabError` with its line.
