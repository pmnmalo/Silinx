In short:

- **VHDL:** a function that calls itself and whose last turn returns from an `if` inside an `if`, or from a `case`, gives the right
  value and is synthesized. It gave a wrong value, and its synthesis stopped.

In detail:

- **The turns of a function that calls itself (#11083):** told also when its last one returns from inside an `if`, a `case` or a loop
  with nothing after it, when it is chosen by a `case`, and by a condition of the turn and of a signal (`n = 0 and e = '1'`).
