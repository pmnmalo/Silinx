In detail:

- **The run-time bounds of a VHDL slice, read or written, are checked before it is made (#11432)**: outside its vector or array, an error (`slice 5 downto 0 out of range 3 downto 0`); a null slice is none.
