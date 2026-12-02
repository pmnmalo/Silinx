In short:

- **No more Change Mode: the bench decides.** Place a board or a chip on a circuit's bench and the project becomes a
  single device; place a second device and it becomes a multi-device project. Taking a device off the bench changes
  nothing: it stays in the project, no file deleted.

In detail:

- **A project is what its bench holds (#6906, its phase 1):** `core/bench-shape.js` reads a bench's devices (its boards,
  its chips, its processor boards, its instruments) and its shape: none a circuit, one a single device, two or more a
  multi-device project. Saving the bench in the Circuit editor (`web/js/bench-shape-ui.js`), or the MCP's `edit_circuit`
  on it, changes the project by Change Mode's plans (`core/mode-change.js`): a circuit's first board its single device's
  (its constraints written from the board's pins; a chip its device's), a second device its multi-device (the first
  device's files into its folder, its bench the System's). A device only raises the project: one taken off the bench
  stays in the project, nothing deleted (Pedro's correction); an empty multi-device project stays one as its devices
  are placed. No mode refuses a part on the bench any more (`core/mode-parts.js`);
  a release build refuses a second device (multi-device is in the development build). Change Mode is gone: its menu
  item, Project Properties' Project Mode (its name alone now) and the MCP's `mode` of set_design_properties and
  set_project_properties; the refusals that named it say what to do instead. Docs: modes, getting-started, features,
  projects, circuits-reference, ai-mcp, PROJECT, ARCHITECTURE. Tests: bench-shape (new), mode-parts, mcp-mode,
  mcp-project-properties, mcp-processor, mcp-system-top, processor-shield, circuit-chip, project-profile, system-top;
  UI bench-shape (new: a board placed; a device taken off, nothing changed), mode-parts,
  project-properties, design-only, system-top.
