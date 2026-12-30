In detail:

- **No warning of a latch that is not in the circuit, for a procedure with an early `return` (#11774, #11817):** a signal or a variable that
  every path assigns, some of them ending in a `return`, an `exit` or a `next`, made the synthesis say `Latch inferred`. A path that
  does leave it unassigned is still said. The same for a loop that a `return` or an `exit` leaves, whose latch was in the circuit too.
