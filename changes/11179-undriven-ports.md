In short:

- **VHDL simulation: a component still to be written no longer hides another driver's value:** a port that nothing drives
  inside its entity adds nothing to a shared signal.

In detail:

- **A VHDL port's bits that nothing drives inside add nothing to what they are connected to (#11179):** an `out`, `inout` or
  `buffer` port's, connected whole, to a part, bit by bit or by a slice of the port, through several levels too. Beside
  another driver the signal has that driver's value (it was `X`, but for a whole port); with none, the port's default, or
  `X` (with an `inout` it was `Z`, or the signal's initial value). A process inside the entity drives from the port's
  default, and one outside from the signal's initial value, until they first assign it; the synthesis gives a register
  the same power-up value, as XST gives it (Spartan-3E and Spartan-6): with an `inout` port it was the signal's, and
  beside an `out` port that nothing drives the port's.
