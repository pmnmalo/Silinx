In detail:

- **The simulation of an aggregate with a record in it (#10458)**: `i <= (e, i(0), i(1))`, with `e` a record signal or variable, kept the record itself in the array, so that
  a later write to one of `e`'s fields changed the array too. The array has a copy now, as an array in an aggregate and in SystemVerilog's assignment pattern (`'{h, h}`).
