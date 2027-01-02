In detail:

- **VHDL: a constant index of a variable with the range of a run-time slice (#12310)**, `r(1) := '0'` in a function called with `q(k downto 0)`, was refused since #11614,
  "index 1 out of range for 'r'", though the slice has that bit: such a function is made once for each length the slice can have, and with the shortest the index is outside.
  It is an error only where it is outside with every length. Test: lang-vhdl-parameter-length.
