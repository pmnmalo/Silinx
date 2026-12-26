In detail:

- **A Verilog `defparam` of one instance of an array of instances (`defparam b[1].P = 5;`) is applied (#11138)**, one inside a generate block too; both were
  ignored with no message, in simulation and in the circuit, which was built with the module's own value. A `defparam` that names no instance is a warning.
