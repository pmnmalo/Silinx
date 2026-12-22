In short:

- **Verilog translated to VHDL computes the same values:** a shift by `h + 1`, an index `a[h + 1]`, `~(a ^ b)` given to
  a wider signal, and a `?:` ending in a condition gave other values than the Verilog's, with no message.

In detail:

- **A shift's amount and an index read on their own, as Verilog does (#9690):** `h + 1` was h's width in VHDL, its carry
  lost; it is resized to the bits its greatest value has: `to_integer(resize(unsigned(h), 4) + 1)`. The same for the
  other expressions Verilog reads on their own (a concatenation's parts, `$signed`'s argument, a condition), a
  function's arguments (at their parameter's width), a `case`'s selector (at the widest choice's), and the two values
  of a `?:` (at one width and one sign). `~^`, `~` and `-` of a bit or a literal set the bits up to their context's
  width; a number shifted by a signal is a vector of that width; a signed literal with its first bit set is negative
  (`8'shff` is -1); a condition beside a vector in `^` or `==` is refused, with its line.
- **A `?:` whose last value is a condition (#9720):** `s ? e : (b && d)` lost `s` and `e`.
