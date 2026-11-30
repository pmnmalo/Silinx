In short:

- Circuits: a part package may have a potentiometer, an analog input turned with its − and + in Try it.

In detail:

- **A part package's potentiometer (#6513, #6394):** a bit `pot` (`core/part-check-bits.js`: its two ends' pins and its
  wiper's, each of its own, its resistance from 100 Ω to 1 MΩ; a part drawn only's) solved by the analog side as the
  library's potentiometer (`core/circuit-analog.js`: two resistors by its position, a circuit with one analog), its
  position the part's sensed value (`core/part-bits.js`: its `sense`), so Try it's − and + (`web/js/circuit-draw-bits.js`:
  its knob, its position) and `simulate_drawing`'s steps set it as the library's. Part info's text names every kind of
  bit. Docs: circuits; SECURITY.md. Tests: part-bits (the wiper's volts at 50, 100 and 20 %), mcp-parts, UI
  circuit-part-packages (+ clicked in Try it, the voltmeter following).
