In short:

- VHDL-2008: `minimum` and `maximum` of two `unsigned` or `signed` of different lengths give the right value.

In detail:

- **VHDL-2008's `minimum` and `maximum` of two vectors of different lengths (#12262)** took the first one's length, the other cut to it: `maximum` of "10" and
  "0111" gave "11". Of `unsigned` and `signed` the result is now as long as the longer, an integer beside one of its type and length. Of `std_logic_vector` and
  `bit_vector` the result's length would depend on the values: an error that says so, where a wrong value was given with no message.
