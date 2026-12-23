In short:

- Spartan-3E: the minimum period of a design whose slowest path ends at a block RAM's address is no longer too short.

In detail:

- **The timing of a block RAM's address (#10069):** the wires to it were counted 0.18 ns too short: a small design's period came
  out 4 % shorter than ISE's, and is now 1 % longer. Other designs keep their period.
