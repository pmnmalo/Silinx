In detail:

- **A static Verilog task's `output` argument keeps its value from one call to the next in the circuit too (#12149)**, as in the simulation and as its
  own variables do: a task that reads it before it assigns it (`y = x; x = a;`) took what the caller's variable had instead. It is one register,
  or latch, for all the calls of a block; where two blocks call the task each has its own, and a warning says so. An `automatic` task, and one
  that assigns its outputs before it reads them, are as before.
