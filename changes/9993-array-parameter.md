In short:

- **VHDL translated to Verilog:** a function that takes or returns an array is refused with a message that names it; the
  translation stopped with an internal error, or gave wrong Verilog.

In detail:

- **A function's array parameter or result, VHDL to Verilog (#9993):** refused with the function's name and line, as
  Verilog's functions have no arrays. A parameter of an unconstrained array type stopped the translation with an
  exception (`Cannot read properties of null`); one of a constrained type, or an array result, was written as one
  element, with no message.
