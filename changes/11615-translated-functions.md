In short:

- **VHDL to Verilog**: a translated function gives the VHDL's values: its variables start at their initial values, which were lost with no message.

In detail:

- **VHDL to Verilog: what a function declares (#11615):** its variables and constants, arrays too, start at their values in each call, as the function's first statements; they were left with none, so the result was unknown. A loop's integer is declared in its
  function, no longer after it in the module, which Icarus Verilog refuses, nor shared with a process that calls the function in a loop of the same variable. A variable with no value of its own starts at its type's left (0 of `integer range 0 to 255`, an enumeration's first), as in VHDL, and
  one of `std_logic` or `time` unknown: it kept the last call's value. No start is written for one surely assigned before it is read. In a function and in a process, a loop whose variable hides a variable, a signal or another loop's variable of its name has an integer of its own, `i_loop`, where it changed the hidden one. Test: translate-functions.
