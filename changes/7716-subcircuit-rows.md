In short:

- The Design pane: a device inside a sub-circuit of the bench says where it is, `U1_uno (Arduino Uno, in U1)`.

In detail:

- **A sub-circuit's device's row (Fixes #7716, after its two steps):** each node of a bench's sub-circuit carries its
  placement on the bench (`within`: U1, U1/U3; core/system-doc.js readSystem, core/project-nodes.js), and its row in the
  Design pane and in the tasks' trees says it in its meta, `(Arduino Uno, in U1)` (Portuguese `em U1`); `project_info` the
  same (its nodes' `within`, its text's `in U1`). Tests: bench-flatten (unit), mcp-bench-subcircuit, the UI test
  circuit-subcircuit-devices (English and Portuguese); the user's guide (systems.md).
