In short:

- **Silinx HLS, the C simulation of an integer beside a `float`:** the integer is rounded to `float` first, as C does, so the co-simulation
  no longer blames right hardware.

In detail:

- **An integer beside a `float` in the C simulation (#9674):** rounded to `float` before the arithmetic and the comparisons
  (`4294967295u == 4294967296.0f` is 1, `0.1f * 16777217` is 1677721.62), and a `long long` rounded once, not first to a double.
