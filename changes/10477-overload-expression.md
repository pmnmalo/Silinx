In detail:

- **VHDL: an overloaded function or procedure given an expression of `std_logic_vector`s (#10477)**, `f(x and y)`, `f(not x)`, `f(x & y)` or `f(g(x))`, called the alternative for
  `unsigned` when there was one, with no message; with `std_logic_signed`, `f(x + y)` the one for `signed`. It calls the one for `std_logic_vector`.
