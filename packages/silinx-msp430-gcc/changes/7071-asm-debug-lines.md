In detail:

- **An assembly source's lines for a debugger (#7071):** `compileSteps` gives `as` `-g` for a `.s` and a `.S` when
  `debug` is on (the default), so an assembly program's ELF has its DWARF line table; a C source's lines remain cc1's.
