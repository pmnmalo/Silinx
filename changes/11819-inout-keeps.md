In short:

- **A wrong circuit corrected**: a variable given to a procedure as `inout`, and left as it was on some path, keeps its value in the FPGA, as it
  does in the simulation. So does a signal that a Verilog task gives by its name, and one given beside another that keeps its value has one driver: some of those designs were refused.

In detail:

- **A variable given to a procedure as `inout` keeps its value (#11819):** where a path of the procedure leaves it as it was, in a
  combinational process, what read it after the call followed the data, with no latch in the circuit. The same for a Verilog
  task's or void function's `inout`, and for a static task's `output` that a path leaves unassigned. A variable that every path of the
  procedure assigns is no latch, and none is said.
- **What a task gives by its name (#11841, #11843):** a signal of the module that a Verilog task or void function assigns on some paths, and
  a VHDL variable that a procedure called by another one assigns, keep their value too: what read them after the call followed the data. In
  a block where another variable keeps its value, a signal that a task gives had two drivers: the design was refused, or warned of falsely.
- **A variable that a Verilog `for` leaves as it was keeps its value where the body moves the loop's own variable (#11826):** the synthesis
  took the turns of the loop's header for those it makes, and the circuit followed the data.
- **`v := v` in a procedure (#11867):** a process's variable given its own value there is left as it was, as one given so in the process: the circuit
  could have no driver for it. A variable that takes its own value through a copy (`w := v; v := w;`) keeps it too.
