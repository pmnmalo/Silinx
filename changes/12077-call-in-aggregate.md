In detail:

- **VHDL: a function told apart by its result alone (#12077)**, called in an aggregate given to an overloaded function, has the error that names the two: it was a
  wrong value with no message, or the right one where the two functions give the same, which is refused too. That error, and that of an operator of the design's own, are said in place of the elaboration's on the same line.
