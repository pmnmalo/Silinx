In short:

- Circuits: a part package may have LEDs, seven-segment displays, switches and buttons on its body, played in Try it,
  and test vectors run when it is imported, their outcome in its Part info.

In detail:

- **Part packages, phase 3 (#6492, #6394):** `core/part-check-bits.js` reads a package's `"bits"` (at most 16: `led`,
  `seg7`, `switch`, `button`, each bound to its pins by name, at a place of the grid; a switch or a button drives an
  output of a part drawn only) and its `"tests"` (at most 256 steps of 0 and 1: `set`, `expect`). `core/part-bits.js`
  makes the bits the library's lamps, inputs and sources (a drawn part's pins then out or in, so the circuit's HDL reads
  them), so Try it, the Board Emulator, the circuit's ports (`<label>_<bit>`) and simulate_drawing take them; and runs
  the tests on a table, a core (within its budget) or the switches: the import's line says how many pass, a failing
  step is a warning (the first three), Part info's Tests row. A drawn part with bits gets no "drawn only" warning.
  `web/js/circuit-draw-bits.js` draws them on the body (an LED lit in its colour, a display's segments, a switch's lever,
  a button's cap held while pressed). Docs: circuits; SECURITY.md. Tests: part-bits, mcp-parts (simulate_drawing), UI
  circuit-part-packages (the bits clicked in Try it, Part info's tests, Portuguese), i18n-templates.
