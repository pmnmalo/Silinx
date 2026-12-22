In detail:

- **The Spartan-3E's I/O standards and drives checked before the placement (#9718):** `iosWithoutBits(ios, free, padFeats)` finds the
  I/Os the bit database has no bits of, by their port, with the standards and drives their pad has: an error of `par` when the
  run's steps have `bitgen`, a `WARNING:Place` when they do not.
