In detail:

- **SystemVerilog's unique, unique0 and priority if and case, inside, case … inside and foreach (#8034):** the parser
  reads them (a qualifier on the if or case; `inside` at a relational operator's precedence, its items a value by ==, a
  literal's x, z and ? bits masked out, or a range; `case … inside` as an if chain of its items' sets; `foreach` as
  nested for loops from each dimension's $left to its $right). The simulator checks the qualified statements' every
  condition or choice, and reports a violation as a deferred warning (dropped if its process runs again in the same
  time step, flushed at its end or at $finish). Synthesis writes a qualified case with `(* full_case *)` and / or
  `(* parallel_case *)`. Words `unique`, `unique0`, `priority` and `inside` stay names elsewhere.
