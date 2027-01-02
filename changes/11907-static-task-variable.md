In short:

- A Verilog task whose own variable keeps its value from one call to the next now makes the circuit that the simulation shows.

In detail:

- **A static Verilog task's own variable (#11907):** one that some path leaves as it was, and that is read after it, had no latch in the circuit
  (`task p; reg q; begin if (a) q = d; y = q; end endtask`: `y` followed `d`), and in a clocked block each call had a register of its own. It is
  now one variable for all the calls of the block. Where more than one `always` block calls the task, each has its own in the circuit, and a warning
  says so. An `automatic` task, and a variable given on every path before it is read, are as before.
