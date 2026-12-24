In short:

- **Arrays of vectors:** an array given whole to one whose range goes the other way (`words(4 to 5)` to `words(1 downto 0)`) has its elements in the right order.

In detail:

- **An array assigned whole to one of the opposite direction (#10271)**, VHDL or SystemVerilog, had its elements reversed with no message, in the
  simulation and in the synthesis. They now correspond left to right, as the languages say: signals, variables, initial values, slices,
  parameters, results, generics and comparisons; SystemVerilog's arrays of arrays, classes, dynamic arrays and queues too.
