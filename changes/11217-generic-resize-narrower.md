In short:

- **VHDL translated to Verilog**: `resize` of a signed value to a width that a generic gives is right for every value of the generic, and fewer expressions of such widths are refused.

In detail:

- **VHDL translated to Verilog: `resize` where a generic decides if the value is made wider or narrower (#11217):** `resize(g, N)` of a 4-bit `signed` lost its sign with `N` below 4, with no message; `resize(c, N - 1)` and `resize(c, 4)` were refused. The sign and the low bits are kept now, as
  `numeric_std` does.
- `resize(unsigned(d) + 1, N + 1)` of a `signed` `d`, `signed(resize(a * b, 2*N + 1))`, `signed(resize(a(2 downto 0), N))`, `resize(c * d, 2*N + 1)`, `abs` and `/` of a resized value and the like are translated, where they were refused.
- An 11-bit value resized to `N + 1` in a product was written with a repeat count that is negative for a small `N`, which no tool takes.
- `shift_right(resize(a, N + 3) - 2, 1)` shifted the borrow of the subtraction in: bits past the vector's width are cut first. `resize(d, N + 1) mod 3` with `N` above 32 lost the bits past 32.
