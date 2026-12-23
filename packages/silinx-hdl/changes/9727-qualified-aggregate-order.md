In detail:

- **A qualified aggregate with several named choices (#9727):** `std_logic_vector'(1 => a, 0 => b)` has its least choice on
  the left, as its index subtype `natural` rises (IEEE 1076, array aggregates) and as ISE's XST reads it; it was read with the
  greatest on the left, so a design written this way changes its result, in simulation and in synthesis.
