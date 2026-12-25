In detail:

- **SystemVerilog: a struct's member is written through two indices or more, `m[1][0].n = 9` (#10528)**, simulated and synthesized, as it was read: it was a syntax error,
  `expected '=' but found '.'`.
