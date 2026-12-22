In short:

- **Circuits of circuits to any depth:** a circuit of the bench holding five others, one inside the other, is offered as a
  part like the ones below it.

In detail:

- **The drawings with no HDL file are made in memory to any depth (#9695):** a chain of circuits or of schematics was made
  four levels deep only, those above no part of the Parts panel's nor of the MCP's `circuit_parts` and `edit_circuit`; they
  are now made level by level until nothing new appears, a cycle or a drawing with errors ending it, by one rule for the
  page and the server (`core/drawing-rounds.js`).
- **The parts' list reads the project's circuits once (#9695),** not once for each circuit with no port.
