In detail:

- **`$test$plusargs` and `$value$plusargs` (#9118, IEEE 1800-2017 21.6):** they read the simulator's new option
  `plusargs` (['UVM_TESTNAME=t', …], each without its `+`): the first that begins with the string, or with the format's
  text before its `%`, its rest read as `$sscanf` reads it (`%s` all of it); none, 0 and the variable as it was. Before,
  both were 0. Tests: lang-verilog-sv-plusargs.
