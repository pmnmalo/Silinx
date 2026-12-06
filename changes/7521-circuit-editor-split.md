In detail:

- **The Circuit editor's mount split (#7521, #405):** `mountCircuitEditor` was 299 lines, the limit 300; before #7518
  adds to it, its Try it inputs under the pointer moved to web/js/circuit-try-input.js (`tryInput`), its drawing's bounds
  to web/js/circuit-draw.js (`circuitBounds`), its Try it bar and a read-only editor's hidden tools to
  web/js/circuit-toolbar.js (`circuitSimBar`, `readOnlyTools`), as they were: no change of behaviour. Test:
  circuit-try-input (each input's action on a stand-in simulation, the bounds).
