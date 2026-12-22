In detail:

- **`$unsigned` of one bit translated to VHDL (#9691):** `$unsigned(e)` was `unsigned((0 => e))`, a conversion of an
  aggregate, which VHDL refuses ("cannot determine the type of the aggregate"); it is the qualified `unsigned'(0 => e)`, as
  `$signed`'s is.
