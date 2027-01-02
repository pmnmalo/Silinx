In detail:

- **VHDL: the package's function of `- (e & f)` or `abs (e & f)` (#12113)**, which are a `signed`'s with `numeric_std`, is the one called when the design
  declares one of the same name for an `unsigned`: the design's was called, with no message and another value.
