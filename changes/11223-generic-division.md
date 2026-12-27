In short:

- **VHDL translated to Verilog**: `mod` and `/` of a signed vector whose width a generic gives and an integer that does not fit it are the VHDL's.

In detail:

- **`numeric_std`'s `/` and `mod` of a vector of a generic's width and an integer, translated to Verilog (#11223):** the result is the vector's width with its sign, as the package has it and as a known width already had (#11206): `c mod 300` of 8 bits, `c` -12, is 32; it was 288, and
  `(c mod 300) / 5` another value, with no message. The text is right for every value of the generic: `c mod 300` is `(c % 300 + 300) % 300` with its low bits kept, `c / 8` is `N == 4 ? 0 : c / 8`.
- `mod` by a constant above 2 ** 30, of any width, no longer passes the 32 bits of an integer (`c mod 2147483647` of 3 was 2).
