In detail:

- **SystemVerilog's process class (#8665 part 2g, for Accellera's UVM):** `process::self()`, `status()` and the states
  (`process::FINISHED`, `RUNNING`, `WAITING`, `SUSPENDED`, `KILLED`), `kill()` of another thread or of itself,
  `await()`, `srandom()`, `get_randstate()` and `set_randstate()`; `event e;` as a block's or a function's declaration;
  a function may return a `chandle` or a `process`. Tests: lang-verilog-sv-process.
