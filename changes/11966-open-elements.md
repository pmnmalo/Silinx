In short:

- **VHDL-2008**: arrays and records of vectors with no bounds, `m(0 to 1)(3 downto 0)`, have the elements they are given: each had one bit.

In detail:

- **VHDL-2008: arrays and records whose elements have no bounds of their own (#11966, IEEE 1076-2008, 5.3.2 and 5.3.3):** with `type m is array (natural range <>) of std_logic_vector`, the elements of `signal x : m(0 to 1)(3 downto 0)` had one bit, with no message, and so had a record's field, `r(d(1 downto 0))`: a wrong value in the simulation and a wrong circuit. They have now the bounds given, at any depth, as in GHDL, `open` too; a constant, a parameter, a port, a generic and a function's result take from their value the ones left out. Where there is no value to take them from, where they are given twice, and where an array is given to another whose elements have another length, it is an error, which says what to write.
