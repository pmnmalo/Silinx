In short:

- **Spartan-3E and 3A: a VHDL `bit` signal with no initial value starts at 0 in the circuit too**, as in the simulation and as with
  XST, a register with an asynchronous preset included.

In detail:

- **Spartan-3E and 3A: a register of an internal VHDL signal or a process variable of type `bit` or `bit_vector` with no
  value written starts at 0 (#11567):** with `INIT` 0, as XST gives it and as the simulation shows it. One with an
  asynchronous preset started at 1. An array of `bit` too, a signal or a process variable; a record's field and an array of
  `bit_vector` have none, as with XST. An output port's register still has none, an inner unit's too, as with XST, and the
  other families do not change.
