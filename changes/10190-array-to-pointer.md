In detail:

- **Silinx HLS: an array given to a pointer to one value (#10190)**, `f(3, b)` with `int b[4]`, is its first element, as in C: `*b` stopped the
  C simulation, and with `b[0]` the co-simulation said a mismatch that was not one.
