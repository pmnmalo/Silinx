In short:

- A Verilog function that keeps a value from one call to the next now makes the circuit that the simulation shows.

In detail:

- **A static Verilog function's kept values (#12099):** a variable of its own, or its result, that some path leaves as it was
  (`function f; input g, x; begin if (g) f = x; end endfunction`) had no latch in the circuit, with no warning: `y = f(a, d)` followed `d`. It is
  now a latch, with Yosys's warning, or a register in a clocked block, one for all the calls of the block, or of
  the continuous assignment. Where more than one of them calls the function, each has its own in the circuit, and a warning says so. In a `case` item, or where a loop's turns
  depend on it (its condition, its step, its variable), such a call is built as before, keeping nothing, and a warning now says so, that the board can differ from the simulation, and what to write. An `automatic` function, and one that gives every value on every path, are as before.
