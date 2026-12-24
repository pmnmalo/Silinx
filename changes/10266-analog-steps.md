In short:

- **Try it of a circuit with a function generator runs smoothly:** it kept the page busy, and all but froze after 8
  seconds.

In detail:

- **A circuit's analog side takes the steps it needs (#10266):** a step that arrived a rounding short of its size counted
  as cut short, and the next one did not grow: an RC on a 100 Hz square took some 15 times too many, and 15 times more
  again past 8 simulated seconds. A square wave's period takes 200 steps at least, none asked under 1 µs, so that an
  oscilloscope measures a small ripple as before.
