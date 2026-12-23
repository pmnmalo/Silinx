In detail:

- **Named choices given to a `(0 to n)` vector (#9777):** translated to Verilog, `y <= (0 => a, 1 => b)` came out
  reversed; each choice now gives its own bit.
