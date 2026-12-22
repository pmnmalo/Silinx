In short:

- **VHDL:** a vector filled from one bit by a range, `std_logic_vector'(7 downto 0 => a(0))`, compiles as an operand and as
  a conversion's argument.

In detail:

- **A qualified aggregate whose choices are ranges (#9693):** `std_logic_vector'(7 downto 0 => a(0))` as an operand or a
  conversion's argument was refused ("cannot determine the type of the aggregate"): its width was found from single
  literal choices only. It is its choices' span: ranges, generics and constants too (`N - 1 downto 0 => x`); a single
  choice other than 0 (`std_logic_vector'(4 => x)`) is one bit, no longer five.
