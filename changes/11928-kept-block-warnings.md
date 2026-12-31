In short:

- **Fewer repeated warnings**: the synthesis no longer says a warning twice of a process that keeps a variable, for what that variable does not need.

In detail:

- **Warnings said twice (#11928):** a combinational process that keeps a variable and reads it after its assignment is written to Yosys in two
  blocks, and the second, the variable's, had all the process: a latch or a logic loop of a loop that the variable does not need was said
  for each. The second block has now only what the variable depends on; one that calls a function has it all still.
