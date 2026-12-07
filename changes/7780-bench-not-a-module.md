In short:

- The project's bench is no longer offered among the project's modules in a circuit's Parts panel, nor placeable in a
  circuit or a schematic.

In detail:

- **The bench is the project's root, never a module (Fixes #7780):** since #7771 a circuit holding devices with no port
  is a part of its own, and the bench is one: the Parts panel offered it, and placed in a circuit it became `U1 : bench`,
  a module missing. Its module is no part now (core/circuit-modules.js moduleParts: the bench's drawing, or its HDL at
  the project's root); placing it is refused with its words, "the project's bench is its root, not a module: no circuit
  nor schematic holds it" (core/bench-flatten.js subCircuitRefusal: the Parts panel's paste, `edit_circuit`;
  `place_instance`), and a circuit holding one already is the Check's error, `U1 (bench): …`, not a part missing
  (core/circuit-check.js, the project's bench's module given to it). Tests: module-parts (unit), mcp-bench-not-module,
  the UI test bench-not-module (new, Portuguese).
