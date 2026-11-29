In short:

- A processor board's Board project with a shield shows what it builds: the Design pane's top row is its Assembly (the
  shield's circuit, the bench), the board under it and the board's program under the board. A double-click on the board
  opens its program, not the System editor.

In detail:

- **The assembly model, phase 1 (#6314, roadmap #6313):** a circuit node whose circuit holds boards is an assembly, its
  devices the nodes those boards name (`core/project-assembly.js` projectAssemblies, from the files as they are: no format
  change). The Design pane draws each one as an Assembly row (`Montagem` in Portuguese), its circuit's `[Circuit]` badge
  opening the bench, its devices' rows under it: a Board project's shield is its top row, the board and its program
  under it, no `shield` folder row nor a second `shield` row; a System's bench (adc-pmod) is under the System, its board
  under it. A Board project's board row opens its program (its first source), not the System editor. A microcontroller's
  sources come before the firmware made from them (`clock.ino`, then `clock.hex`). The MCP's `project_info` says the
  assemblies (`assemblies`: `{ node, circuit, devices }`, and a line of them). Tests: project-assembly (every example,
  against core/system-circuit.js's reading of a circuit node's boards), mcp-project-nodes, the UI test design-assembly
  (both interfaces, Portuguese); processor-shield, processor-examples, device-badges and system-emu-usb now expect the
  Assembly's rows.
