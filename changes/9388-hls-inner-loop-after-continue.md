In detail:

- **An inner loop of a constant count, after a `continue`, a `break` or a `return` of a pipelined loop or with a `return`
  in it (#9388),** is unrolled as any other: it was refused as one whose count depends on the inputs.
