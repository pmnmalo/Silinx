In short:

- **VHDL: an output port with no initial value is `'U'` until it is assigned**, also when the signal connected to it has an initial value: a flip-flop with no reset no longer looks initialized
  because of the test bench's signal. Its register starts at 0 on the board, no longer at that signal's value: give the initial value to the port, or to the signal the register is.

In detail:

- **The start of a signal that an output port drives (#11113):** the port's value, its default or `'U'`, replaces the signal's own initial value, as the standard says, in the simulation and in
  the synthesis alike; of a port connected to another, the innermost's.
