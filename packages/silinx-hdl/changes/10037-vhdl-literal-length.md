In detail:

- **The length of a `signed` with a string literal (#10037):** `v + "0001"` has 4 bits with a `v` of 4, not 5 (a false "width
  mismatch" warning, a wrong `'length`). With `std_logic_signed`, a literal inside a text expression (`report`) is signed beside a
  `std_logic_vector`.
