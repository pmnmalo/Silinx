In short:

- **VHDL: a slice whose length changes compared:** `c(k downto 0) = "111"`, `k` a signal, was true for slices of other
  lengths, and on the board the slice kept bits past its end. Silinx 16.0.3 has the fault.

In detail:

- **A slice whose length is known at run time only (#9956):** `=` between `std_logic_vector`s is true only when the lengths
  are the same, as VHDL has it; the shorter one was extended with zeros. The synthesis cuts the slice to its length where it
  is an operand (`unsigned(c(k downto 0)) > 4`): it gave the bits above it too.
  A vector made of such a slice (`'0' & c(k downto 0)`) is compared by its value, its length not known (#9963).
