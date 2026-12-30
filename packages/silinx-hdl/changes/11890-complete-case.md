In short:

- **A VHDL `case` that lists every value of an enumeration, with no `when others`, no longer makes latches:** the next state and the
  outputs of a state machine of three states, for example, had a latch each and its warning, and some circuits were wrong.

In detail:

- **A VHDL `case` that chooses every value of an enumeration or of an integer's range, fewer than its code has, is written for Yosys with
  its last choice as the default (#11890)**: three states take two bits, and Yosys saw a fourth code that assigns nothing. A signal given
  there became a latch, and a variable read after it was wrong in the circuit where a choice gives it a constant. The simulation was
  right. So too a `case` of an operation on a part of a vector, `m(1 downto 0) and m(3 downto 2)`, with its four values and no `others`. A
  `case` of a signal or a variable whose type has a value for every code, and a `case` with `others`, are written as before. Test:
  synth-case-complete.
