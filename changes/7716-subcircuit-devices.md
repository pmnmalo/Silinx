In short:

- A multi-device project's bench: the boards, chips and instruments inside its sub-circuits are devices of its System, a
  Library circuit placed several times giving each placement its own devices (U1_uno, U2_uno).

In detail:

- **A bench's sub-circuits' devices (part of #7716):** a board, a device's chip or an instrument inside a circuit the bench
  holds as a chip, at any depth, is a node of the bench's System, as one on the bench itself, its circuit's cables the
  System's (core/bench-flatten.js, read by core/system-doc.js readSystem and core/project-system.js projectSystem). A
  Library circuit (lib/) may be placed several times, each placement's devices named after it (U1_uno, its folder U1_uno/;
  nested ones U1_U3_uno); one of the project's own once only, its devices keeping their names, a second placement left out
  and said. The server reads the project's circuits with its System (server/system-texts.js: project_info, the build plan,
  Implement, the firmware builds, New Source), the build plan's links taking the sub-circuits' cables. Tests: bench-flatten
  (unit), mcp-bench-subcircuit; the user's guide (systems.md). Next: the Parts panel and `edit_circuit` (a second placement
  refused, a device's module circuit holding none), then the Design pane's rows ("(in U1)").
