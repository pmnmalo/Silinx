In detail:

- **VHDL functions that take a slice of their parameters' bounds (#10547):** the slice has its run-time length inside the
  function, and a function that returns one has a `lengthFn`, of the same arguments, that gives its result's length: its
  call node's `len`.
