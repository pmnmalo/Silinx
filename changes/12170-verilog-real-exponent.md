In detail:

- **Verilog: a real number with an exponent and no decimal point, `1e3`, `1E-3` or `1_0e3` (#12170)**, is taken, in a delay and a parameter too.
  It was refused, `expected ';' but found 'e3'`. Test: verilog-real-exponent.
