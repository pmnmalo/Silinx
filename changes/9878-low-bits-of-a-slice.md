In short:

- **Verilog translated to VHDL:** the low bits of a part-select (`b[7:3]` given to 4 bits), and of a vector that does not end
  at 0, are the right ones; the VHDL written read outside the vector's range.

In detail:

- **A vector's low bits by its own range (#9878):** the translator to VHDL takes a narrower value's bits, one bit and a
  reduction's bits from the range's right end: `b(6 downto 3)` for `b[7:3]`, `u(7 downto 4)` for a `[11:4]` vector, `r(4 to 7)`
  for a `[0:7]` one, an element of a memory too. They were `b(7 downto 3)(3 downto 0)`, `u(3 downto 0)` and `r(3 downto 0)`.
