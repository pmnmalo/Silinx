In short:

- **Verilog, a `real` printed**: `$display(x)` and `%p` write 1.5 as `1.5`; they wrote `2`.
- **Verilog, a `real` rounded as in C**: a value just between two goes to the even one, so 1.625 printed by `%0.2f` is `1.62`, no
  longer `1.63`. A test bench that compares printed values may need its expected ones changed.

In detail:

- **Verilog, a real printed (#10558):** with no format of its own, or with `%p`, it is written as `%g`, in `$display`, `$write`,
  `$strobe`, `$monitor` and `$sformatf`; it was rounded, as with `%d`. `%g` is C's: six significant digits, an exponent for a very
  large or small value (`123456.789` is `123457`). In `%f`, `%e` and `%g` a value just between two goes to the even one, as in C (0.25
  with `%0.1f` is `0.2`). The Objects panel and the waves show the reals of a queue with their fraction.
