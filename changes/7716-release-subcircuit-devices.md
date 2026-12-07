In detail:

- **A release's single device, the bench's sub-circuits counted (part of #7716, #5202):** in a release, a second device is
  refused counting every device of the project's flattened bench (core/bench-flatten.js benchDeviceCount: the bench's,
  its sub-circuits' at any depth, a Library circuit's at each placement; a circuit not on the bench, its own beside the
  bench's), a circuit holding devices placed too (core/mode-parts.js partModeRefusal's `devices`): the Parts panel, a
  paste and `edit_circuit` the same. Tests: bench-flatten (unit, in a release's build), mcp-bench-subcircuit (a release).
