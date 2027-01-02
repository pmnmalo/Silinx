In detail:

- **VHDL: `std_logic_1164`'s subtypes `X01`, `X01Z`, `UX01` and `UX01Z` (#12090)** are taken, where they were unknown types. The bounds of a subtype of `std_logic` or `bit`,
  `s'right`, are its own, where they were the whole type's with no message, and a subtype of such a subtype, `s range '0' to '1'`, is one bit, not a vector of two.
