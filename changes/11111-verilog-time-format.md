In short:

- **Verilog simulation: `%t` writes times as the standard says**, as other simulators do: with `` `timescale 1ns/1ps ``, `%0t` at 25 ns is now `25000` (it was `25`). `$timeformat(-9, 0, " ns", 0)`
  at the start of the test bench gives `25 ns`.

In detail:

- **`%t` and `$timeformat` (#11111):** a time is written in the smallest precision of the design's `` `timescale ``s, in 20 characters (`%0t`: with no blanks), until `$timeformat` gives its unit,
  decimals, suffix and width, which was ignored. A time between two units is no longer rounded away: `%0t` of `$realtime` at 26.5 ns is `26500`. A design with no `` `timescale `` is in ns, as before.
