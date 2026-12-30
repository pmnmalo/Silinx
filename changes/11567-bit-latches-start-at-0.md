In detail:

- **A latch of an internal VHDL signal or process variable of type `bit` or `bit_vector`, or of an array of `bit`, with no value
  written starts at 0 on the Spartan-3E and the Spartan-3A, as XST's (#11567):** with an asynchronous preset it started at 1. The same
  in a process, in a concurrent assignment and through a procedure. A `std_logic`'s, an output port's and the other families' are not changed.
