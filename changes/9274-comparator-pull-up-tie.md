In short:

- **Comparators in a circuit:** a resistor from an open collector output to the supply's + counts as its pull-up in
  Check Circuit, and an LM393 with equal inputs gives a steady low, no longer "The circuit oscillates".

In detail:

- **Check Circuit: a resistor to the supply's + pulls an open collector up (#9274):** "open collector with no pull-up" is
  no longer said of an output whose net reaches the supply's + (or a Pull-up part) through a resistor, a potentiometer
  or a chain of them, not past the supply's − or another output; with no such path it is, as before.
- **Try it: an LM393's inputs exactly equal give low (#9275):** the two solved voltages differed by rounding (4e-16 V),
  whose sign changed each time the output switched and the circuit was solved again, so the output flipped every
  300 ns. Inputs within 10 µV are now equal, far below an LM393's own offset (some mV).
