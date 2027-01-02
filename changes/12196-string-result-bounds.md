In detail:

- **VHDL: a string that a function returns has its value's bounds (#12196)**: with `return string` the result was numbered from 1, so a parameter given
  `same(s(3 to 5))` read `x'left` as 1 and another character at `x(3)`, with no message. A function that returns some strings upwards and some
  downwards is still numbered from 1, with a warning. Test: vhdl-string-result.
