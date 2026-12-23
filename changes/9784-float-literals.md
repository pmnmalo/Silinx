In short:

- **Silinx HLS: a `float` literal has C's value in the hardware** beside a `double` (`0.1f + b`) and negated twice (`- -2.25f`): the
  hardware had another value, with no message.

In detail:

- **A literal with the suffix `f` rounded to `float` (#9784):** beside a `double`, returned as one, or converted to an integer or an
  `ap_fixed`, it kept the double's value of its text; it is now rounded to `float` first, as in C and in the C simulation.
- **A floating-point literal's sign changed more than once (#9813):** `- -2.25f` had its bits negated as an integer (1.875); each `-`
  now changes the sign alone, and `+` leaves the literal a `float`.
