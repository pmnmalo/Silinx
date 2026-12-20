In short:

- A test bench's Simulation Properties take its plusargs (`+UVM_TESTNAME=my_test`): `$test$plusargs` and
  `$value$plusargs` read them, and UVM runs the test they name.

In detail:

- `$test$plusargs` and `$value$plusargs` read the run's plusargs, Simulate's Simulation Properties' (silinx.json's
  `system.simulate.plusargs`), set by the dialog's *Plusargs* and the MCP's `set_process_properties` `simulation:
  { plusargs }`; Simulate Behavioral Model and `simulate` run with them, saying `Plusargs: …` (#9118).
