In detail:

- **VHDL translated to Verilog: `resize` of a signed value to a generic's width keeps the sign (part of #11217):** `resize(g, N + 1)`, `resize(g(2 downto 0), N)` and the like were extended with zeros, with no message, and `resize(c, N + 1)` could end in "Maximum call stack size exceeded". More of them are translated now, `resize(c, N + 1) - resize(d, N + 1)` among them.
- A signed value made narrower (`resize(c, N - 1)`), or resized from a generic's width to a number of bits (`resize(c, 4)`), is refused with a message where the Verilog written lost its sign. `signed(resize(a, N + 3))` of an unsigned value, once a stack overflow, is `$signed` of the value with zeros on its left.
