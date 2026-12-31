In detail:

- **VHDL: the design's own operator between an aggregate and a literal (#12080)**, `("01", "10") + "11"`, has the error that it is not called; it was one about the
  aggregate's length.
