In short:

- **VHDL**: an overloaded function called with a string literal or an array's slice is the one its arguments' types say.

In detail:

- **VHDL: an overloaded function called with a string literal or an array's slice (#12023):** neither says its type by itself, so the first function declared whose parameters are of the same kind was called, with no message: `g("1010", unsigned(v))` could call `g(x, y : signed)` instead of `g(x : std_logic_vector; y : unsigned)`. The other arguments, and the array that is sliced, say now which one it is, as in GHDL.
