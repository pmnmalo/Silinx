In short:
- Another board in Design Properties puts it on the project's bench, where the old one was.

In detail:
- When Design Properties (or the MCP's `set_design_properties`) gives a project another board, its bench's board part becomes the new board's, where the old one was and turned as it was, keeping its label and id (core/project-bench.js benchForTarget). The console says so, and warns of the wires' ends no longer on one of its pins; a board with no part of its own (or a device with no board) puts the device's own chip there (#6840), one whose package is not known takes the old one off, said. Undo Design Properties gives the old board back on the bench too (#6838).
- A chip part's type names a device whose name holds hyphens too (chip:lcmxo2-1200ze-tg100, chip:lfe5u-25f-cabga381): such a device with no board had no chip on its bench (#6875).
