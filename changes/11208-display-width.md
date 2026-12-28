In short:

- `$display` aligns to the left with `%-10s` and `%-4d`, and a string in a width (`%10s`) gets its blanks.

In detail:

- **The `-` flag of a Verilog format, and the width of `%s` (#11208)**, in `$display`, `$sformatf`, `$fdisplay` and the others: `%-10s` printed `10s` after the value, `%5s` of a vector filled with zeros and that of a string was not
  padded. `%06d` of a negative number has its sign before the zeros (`-00007`), and `%08.2f` has zeros.
