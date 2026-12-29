In short:

- **Check State Diagram** no longer says that a transition is never taken, or a state never reached, from combinations of the inputs
  tried at random.

In detail:

- **Conditions on more than 16 input bits (#10814)** are tried on random combinations, and `a==1` of a 17-bit `a` was said never true
  as none of them was 1. Now only a condition whose own inputs are few enough to try all their values is said never true; the generated
  HDL's comments and the reached states follow.
