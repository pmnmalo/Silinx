In short:

- **Silinx HLS**: its estimate of the LUTs a C function takes, in its warnings and by which it chooses what to unroll, is much
  nearer what the synthesis makes.

In detail:

- Silinx HLS: the LUTs a module takes, by which a loop is unrolled over its partitioned arrays or not, are estimated from the bits
  that take hardware (not the constants, the copies of a sign or the bits nothing reads), with the operations one LUT
  holds together, for the device's LUTs, of 4 inputs or of 6. A `float` addition was estimated at about 5 times its LUTs on an
  Artix-7 and 2.2 times on a Spartan-3E: now about 2.3 and 1.7 times. The estimate stays on the high side, and the figures in the warnings
  change with it (#10238).
