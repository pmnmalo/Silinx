In short:

- **No project type:** a bench's change says what its bench holds now ("on its bench now: Digilent Basys2 (fpga)"), never
  "a single device" or "a multi-device project"; Circuit, Single device and Multi-device only choose a new project's
  examples. Try it of an FPGA with no top module says to set one.

In detail:

- **No project type (Fixes #7996, the maintainer's decision on #7925):** a bench's change (core/bench-shape.js
  benchChangeText: the console's and the MCP's edit_circuit's lines) says what its bench holds now, each device its part's
  title and its label ("p: on its bench now: ESP32 DevKitC (esp), Terminal (pc)."), never a type of project; a project
  opened names its bench's devices ("opened (on its bench: fpga, uno)", none: "no device on its bench"); Try it, Emulate
  Bench and Simulate Bench of an FPGA with no top module say what to do (core/system-build.js: "upduino: no top module
  (Set as Top Module on one of its modules)"); each in Portuguese. The specification says there is no project type
  (PROJECT.md, SYSTEMS.md: one model for every project, the starts only a choice of examples, no method or property
  naming a type, those left to remove in #7925 A2c), and the format-6 fragment no longer speaks of a project's kind.
  Tests: bench-change-text (the lines, several devices, none, in Portuguese), the MCP and UI tests that read them
  (mcp-system-esp32, -pic24, -rp2040, mcp-design-only, mcp-project-properties, system-build, ui/bench-shape,
  ui/multi-device-empty, ui/upduino, ui/colorlight-i5, ui/orangecrab).
