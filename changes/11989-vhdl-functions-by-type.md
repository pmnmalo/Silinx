In short:

- **VHDL functions that share a name:** a design's own `to_integer(std_logic_vector)`, `resize`, `shift_right`… no longer replaces
  numeric_std's for `unsigned` and `signed`, so it may call it inside itself. Where a call needs a function that Silinx cannot tell
  from another of its name (they differ only in the result, or in `bit` and `std_logic`), Check Syntax, the simulation and the
  synthesis now say so, where the wrong one was called with no message.

In detail:

- **An own function with a name of IEEE's packages (#11989):** a call with arguments of none of the design's types takes the
  package's; before, the design's was called for every type (`to_integer` of a `signed` gave the value of an `unsigned`, and one that
  called numeric_std's inside itself stopped with "recursion too deep").
- **Functions that differ in the result only (#11990), or in `bit` / `std_logic` or two integer types (#11991):** the first
  declared was always called; a call that needs another one is now an error (`other-overload`) that names both and says to give one
  another name. A call that was right has no message.
