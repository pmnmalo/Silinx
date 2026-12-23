In detail:

- **VHDL slices of a width known at run time (#9734):** a slice whose bounds come from a signal or a variable had the width
  of their first values, a bit when they had none (`u(to_integer(k) + 3 downto to_integer(k))`). It is the one its bounds
  say, whatever those values, and one that changes keeps its run-time width.
- **VHDL slices of slices (#9735):** a slice's indices are its own range's: `a(11 downto 4)(7 downto 4)` is bits 7 to 4 of
  `a` (it was 11 to 8), and a subprogram given one has its `'left`, `'right`, `'low` and `'high`.
