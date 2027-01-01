In short:

- **Wrong circuit corrected:** a task or a procedure given a whole array that its body also reaches by name, or by another argument.

In detail:

- **An array given whole to an `output` or `inout` argument is copied for synthesis where it makes a difference (#11899)**: when the body, or
  another argument, reaches it too, and when its type has a first value, which the circuit took from before the call. The same for a part
  of an array and a row of an array of arrays.
