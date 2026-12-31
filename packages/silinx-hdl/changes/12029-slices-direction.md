In detail:

- **VHDL-2008: aggregates of slices (#12029):** given to a parameter with no bounds, `f((0 => a, 2 downto 1 => s))` has the direction of its slice's range, `2 downto 0`; a slice of one element says, as a longer one, which overloaded function is called; a slice whose elements have the other direction gives them from left to right; elements with no bounds take theirs from the slice's, `f((1 downto 0 => d))`.
