In detail:

- **An array taken whole by one of the opposite direction (#10271)** has its elements left to right, not reversed: assignments, initial values,
  parameters, results, generics and comparisons, in VHDL and in SystemVerilog, simulated and, where the synthesis takes an array, synthesized, as
  XST reads them.
