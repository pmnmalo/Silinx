In short:

- **A `return` inside a loop, on the board:** a function that returns from a loop went on after it, so a priority encoder was
  always 0 in the synthesis, with no message; the simulation was right. Silinx 16.0.3 has the fault.
- **`exit when` and `next when`, on the board:** they left whatever their condition, and `exit` of an outer loop's label left
  the inner one only. Silinx 16.0.3 has the fault.
- **New in the synthesis:** a `return` in a VHDL procedure or a SystemVerilog task, `break` and `continue`.

In detail:

- **A return in a loop (#10732), VHDL's and SystemVerilog's:** nothing after it is done, nor in the loop's later turns.
- **An exit or a next (#10742)** has its condition and its label, in processes and in functions.
- **Procedures and tasks with a `return`, `break` and `continue`,** which the synthesis refused, are synthesized. XST refuses a
  `return` in a procedure (Xst:822): these are checked against the simulator alone.
- **An `out` parameter that a path through its procedure does not assign (#10732)** kept in the synthesis the variable's value
  before the call; it has its type's first value, as in the simulation, and the synthesis warns of it, at the call's line.
