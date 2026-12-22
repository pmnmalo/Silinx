In detail:

- **Silinx HLS evaluates a constant in C's types (#9386)**: a `static`'s, a ROM's, a named constant's, a `case`'s and a
  loop's bound: `static bool keep = 16;` starts at 1, `(unsigned char)300` is 44, `-1 > 0u` is true, and `case -1:` of
  an `unsigned` is its 4294967295, in the C simulation too. A `static float` takes any constant expression.
