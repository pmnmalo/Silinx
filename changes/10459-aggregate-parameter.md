In detail:

- **VHDL: an aggregate given to a parameter of an unconstrained array (#10459)**, `sum((1, 2, 3))` with `type ints is array (natural range <>) of integer`, was taken as a
  vector of bits: a wrong value, often with no message. It is an array of the parameter's type now, its bounds those of an unconstrained constant's aggregate; the same for
  an aggregate that a function returns and for a qualified one, `words'(a, b)`. The synthesis refuses it with a message, as for a parameter of a fixed size, unless it is constant.
