In detail:

- **A conditional signal assignment schedules each branch with its own delay; an edge of an element at a run-time index
  (#6784):** `o <= a after 1 ns when c else b after 0 ns;` gave every branch the first waveform's delay; its delays are
  now folded with its values (src/vhdl/parse-concurrent.js foldConditional: a branch with no `after` is 0 ns, one delay
  for all kept as it was), concurrent, sequential and in a generate. `rising_edge`, `falling_edge`, `'event` and
  `'stable` take an element of a signal at a non-static index (`falling_edge(an(d))`, `d` a loop's parameter), its bit
  found when evaluated (src/elab-expr.js edgeOperand, src/interp.js); synthesis refuses such a clock (src/synth-module.js)
  rather than taking it for the whole signal's.
