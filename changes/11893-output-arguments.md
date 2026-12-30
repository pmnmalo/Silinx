In short:

- **Wrong circuits corrected:** a task's or a procedure's `output` argument read back in its body, and an `inout` or `output` argument
  given a variable of another width (an `integer` given a `reg [2:0]`).

In detail:

- **The `output` and `inout` arguments of a call are copied for synthesis where it makes a difference (#11893)**, as the language and the
  simulation do; the caller's variable stood for the argument always. An argument of another width was read with its own sign and cut
  to the variable's width halfway; an `output` read back was read from a register that nothing writes, in Verilog and in VHDL-2008.
  Copied too: one whose variable the body reads by its name, one of two given the same variable, and an element whose index another
  argument moves. Every other argument is written as before.
