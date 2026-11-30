In short:

- The Assembly is now the **Bench** (**Bancada** in Portuguese), so that "Assembly" means only assembly language: a
  processor board's **Add Bench** (Create Assembly before) puts a bench around it, the Design pane's **Bench** row has
  **Open Bench**, and the console says "a bench for its Arduino Uno". The Digital Electronic Circuit Wizard makes a
  typical setup (no longer an assembly).

In detail:

- The montagem of #6313's roadmap (a processor board's shield, a System's bench) renamed Bench everywhere it is seen
  (#6466): the board's row's process and menu entry Create Assembly → Add Bench (`Criar Bancada`), the bench's row's
  View/Edit Assembly → Open Bench (`Abrir a Bancada`, the cable's button's already), the Design pane's Assembly row →
  Bench (`Bancada`; `Montagem` gone), the console's line and refusals (`…: a bench for its Raspberry Pi Pico, …`, `… has
  a bench already`), the Circuit Wizard's "typical assembly" a typical setup (its summary's `Setup:`). The MCP:
  `edit_system`'s action `add_bench`, `add_assembly` and `add_shield` its deprecated names (they still work, with a
  warning: `WARNING: add_assembly is deprecated (#6466): give add_bench.`); `project_info`'s `assemblies` now
  `benches`. The user guide (modes, circuits, features), SYSTEMS.md and UI-GUIDELINES.md, the translations and the
  comments. The modules keep their names (`core/processor-shield.js`, `core/project-assembly.js`). Tests: bench-name
  (the interface's labels and lines, the console's and the MCP's texts and the Portuguese dictionary scanned: "assembly"
  only for the language, no "montagem"), processor-shield (`add_bench`, the aliases and their warning), mcp-system,
  mcp-board-io, mcp-project-nodes, mcp-design-only; UI processor-shield (an Arduino's Add Bench in Portuguese: its
  circuit opened, the Bancada row, Abrir a Bancada), design-assembly, device-badges, design-system-groups,
  processor-examples, system-bench-start, system-emu-usb, row-processes, circuit-wizard.
