In detail:

- **src/mistral-constraints.js, the I/O settings nextpnr-mistral 0.3.0 applies (#9320):** the weak pull-up, 3.3-V LVTTL and 3.3-V
  LVCMOS and their current strengths are given to it bit by bit; what it does not apply is said and left out of the QSF it is given.
  readQsf keeps a `WEAK_PULL_UP_RESISTOR OFF` (`pull: null`), a bit's own against its bus's `ON`.
