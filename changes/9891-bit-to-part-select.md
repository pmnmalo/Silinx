In detail:

- **Verilog translated to VHDL, a bit given to a part-select that does not end at 0 (#9891):** `y[7:4] = e` was written as an aggregate
  whose element 0 is outside the part, and the bit was lost; it is `y(7 downto 4) <= "000" & e`.
