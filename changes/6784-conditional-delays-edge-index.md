In short:

- VHDL simulation: each branch of a conditional signal assignment (`when … else`) waits its own `after`, and
  `rising_edge` / `falling_edge` take a vector's element at a loop's index.

In detail:

- **The VHDL simulator's conditional assignments and edges (#6784):** a conditional signal assignment gave all its
  branches the first waveform's delay (`o <= a after 1 ns when c else b;` delayed `b` by 1 ns too); each branch now waits
  its own. `rising_edge`, `falling_edge` and `'event` of an element at a non-static index (`falling_edge(an(d))` in a
  loop) were refused ("falling_edge requires a signal"); they are evaluated at the index's value now, and synthesis
  refuses such a clock. Tests: `test/lang-vhdl-stmts.test.js`, `test/synth-front.test.js`.
