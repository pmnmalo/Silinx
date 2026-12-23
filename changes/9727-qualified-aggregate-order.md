In short:

- **VHDL designs with a qualified aggregate of named choices change their result:** `std_logic_vector'(1 => a, 0 => b)` now
  gives the bits in the order ISE gives them, the reverse of before, in simulation and in synthesis: check a design written
  this way.

In detail:

- **A qualified aggregate with several named choices (#9727):** in VHDL `std_logic_vector'(1 => a, 0 => b)` has its least
  choice on the left, as the standard says and ISE's XST does, in the simulation, the synthesis and the translation to
  Verilog; it had the greatest there, so a design written this way changes its result, in simulation and on the board, to
  ISE's. The same choices given to a vector with no type mark, `d <= (1 => a, 0 => b)`, take the vector's own range, as before.
