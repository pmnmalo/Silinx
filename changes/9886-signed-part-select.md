In detail:

- **Verilog translated to VHDL, a part-select of a signed vector (#9886):** `h != c[3:1]` was written `h /= c(3 downto 1)`, a
  `signed` where VHDL needs a `std_logic_vector`, which compared other values; it is converted where it is not a target nor a
  conversion's argument.
