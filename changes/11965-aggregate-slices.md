In short:

- **VHDL-2008**: an aggregate of slices, `z <= (v, h)`, gives each its place, in the simulation and in the circuit: each was given one bit's.

In detail:

- **VHDL-2008: an aggregate of slices (#11965, IEEE 1076-2008, 9.3.3):** `z <= (v, h);`, `('1', v, "01")` and `(7 downto 4 => v, others => '0')` gave each slice the place of one bit, with no message: a wrong value in the simulation and a wrong circuit. Each has now as many places as elements, as in GHDL: in a signal, a constant, an initial value, a function's argument and its result, a port map, for vectors, arrays and strings. One of another length than its range, an aggregate of slices with more or fewer elements than its array, and an array given to one index or to `others`, are errors. A value of the elements' own type, in an array of vectors, is an element as before; VHDL-93 refuses such an aggregate, as before.
