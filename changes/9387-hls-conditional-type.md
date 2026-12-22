In detail:

- **The C simulation's `c ? a : b` has the common type of both (#9387)**, whatever the expression of the one not taken:
  the co-simulation no longer reports a mismatch against right hardware.
