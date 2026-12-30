In detail:

- **A very long expression in a VHDL process simulates again (#11920):** a process that waits on its signals, with an expression of
  about 2000 terms (`a xor b xor …`), stopped the simulation at its start with "Maximum call stack size exceeded" since such
  processes run on plain numbers (#10578). A statement that nests more than 100 levels is now the interpreter's, as is the whole
  process when it is in a function it calls, with the same values; the rest of the process stays on plain numbers.
