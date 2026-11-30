In short:

- A processor board's Board project no longer shows the System's plumbing: its board's Add Shield is now **Add
  Bench** (#6466), no row offers View/Edit System, and the Bench's row has Open Bench and the board's Simulate Node and
  Emulate Node.

In detail:

- **A Board project without the System's plumbing (#6322, the assembly model's phase 2, #6313):** the board's row's Add
  Shield is Create Assembly (`Criar Montagem`), its console's line an assembly's (`…: an assembly for its Arduino Uno,
  shield/shield.circ.json: place parts and shields on its bench and wire them to the board's pins; …`), its refusals
  too; the file is the same, nothing migrated. A Board project's rows have no View/Edit System and the board's menu no
  System items (Open, Check System, Emulate System); the Assembly's row has View/Edit Assembly and the board's Simulate
  Node and Emulate Node. The Simulate and Emulate pages' Simulate Node and Emulate Node of a processor board run it with
  its assembly, as the Design pane's (`withShield`). The MCP's `edit_system` has `add_assembly`, `add_shield` its old
  name. Tests: processor-shield, mcp-system, the UI tests processor-shield (both interfaces, Portuguese) and
  system-emu-usb.
