In short:

- **Array ports:** a port of an array of vectors (a register file, a table of digits) whose range is not that of the signal connected to it has the right elements.

In detail:

- **An array port with bounds of its own (#10268)**, VHDL or SystemVerilog, was read wrong with no message when they were not its actual's: x in the
  synthesis, and the elements reversed when the directions differed. Its elements are now its actual's, left to right, simulated, synthesized
  and in the C model. An inout port against its actual's direction is refused.
- **An alias of an array of vectors** under other bounds, refused since #10265, is taken when its direction is its object's.
