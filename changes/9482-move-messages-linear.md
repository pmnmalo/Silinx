In detail:

- **The Portuguese of the Move messages takes linear time on any line (#9482):** two patterns took quadratic time on a line
  of thousands of modules with no full stop at its end; the test compares two lengths, not a time with a limit.
