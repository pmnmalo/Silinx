In short:

- On a System project's bench, two boards are joined by a **communication cable**: the Circuit editor's Cable tool picks
  a board's interface (a UART…) and the other board's, and draws the cable as a bundle of its wires with its label
  (`c1 · UART · 9600 8N1`).

In detail:

- **Communication cables on the bench (#6328, the assembly model's phase 3, roadmap #6313):** a cable
  (`core/circuit-cables.js`) joins an interface of one board on a bench to one of the same kind on another, each end
  `node.interface`; it is stored in the bench's circuit (`cables`), its kind and settings its interfaces'. The bench is
  the one source of truth: the System's check takes its cables as links (`withBenchCables`, its wiring), a cable refused
  said as its bench's error (an end on no board of the bench, no interface, two kinds, an interface used twice, an id a
  link's). Drawn as a bundle of its wires between the two boards' pins (web/js/circuit-draw-cables.js), selected, its
  Properties (what it carries, its ends), deleted as any item; the Cable tool on a System project's bench only
  (web/js/circuit-cables-ui.js: a board's interfaces in a menu, then the other's of that kind); the circuit's Check no
  longer says that boards a cable joins join nothing. The MCP's `edit_circuit` `cable { a, b, id }`. Tests:
  circuit-cables, mcp-bench-cables, circuit (deleteItem's message), the UI test circuit-cables (both interfaces,
  Portuguese). Its simulation is the next step.
