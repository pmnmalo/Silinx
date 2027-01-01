In detail:

- **VHDL: `'pred` of a descending integer subtype is the value before (#11955)**, in the simulation and in the circuit: of
  `subtype n is integer range 9 downto 0`, `n'pred(5)` was 6, with no message, and is 4. `'leftof` and `'rightof` follow the direction, as
  before. Test: vhdl-pred-descending.
