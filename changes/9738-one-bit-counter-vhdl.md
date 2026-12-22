In short:

- **Schematic:** the VHDL of a 1-bit counter is legal in every tool: its output takes the count's bit.

In detail:

- **A schematic's 1-bit counter (#9738):** its `Q`, a `std_logic`, was assigned the count converted to a vector
  (`Q <= std_logic_vector(U1_cnt);`), illegal VHDL that Silinx's own front end took; it is now `Q <= U1_cnt(0);`. Wider
  counters and the Verilog are unchanged.
