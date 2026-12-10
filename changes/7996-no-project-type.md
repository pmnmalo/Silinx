In short:

- **No project type:** a bench's change says what its bench holds now ("on its bench now: Digilent Basys2 (fpga)"), never
  "a single device" or "a multi-device project"; Circuit, Single device and Multi-device only choose a new project's
  examples. Try it of an FPGA with no top module says to set one.
- **One way to place a device:** a device placed on any project's bench is named at once and the bench stays open (the
  project read again, not opened again), whatever the project began as; its sources come back when it is placed again.
  Its Undo is *Place Device*.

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
- **One way to place a device (#7925, the maintainer's decision; Fixes #7998):** a device placed on any project's bench is
  named as it is placed (web/js/circuit-cables-ui.js: a bench with no System yet has its System made from the bench, as
  the MCP's edit_circuit does; core/device-folder.js firstDeviceLabelled: the one FPGA or chip placed on a bench that held
  none named by its board's folder, basys2, a processor board by its node, several at once fpga, fpga2), the bench's
  change applied without opening the project again (web/js/bench-shape-ui.js: the project read again, only the moved
  files' documents reopened), its console line read from the bench as written; a device placed again on its own folder's
  sources takes its folder's name and brings them back (#7570, core/bench-shape.js; before, under format 6, its sources
  stayed out and its top refused); its command *Place Device* / *Place Devices* (was *Make Single Device* / *Make
  Multi-Device Project*), in Portuguese. This mends the UI tests format 6 broke on main (ui/bench-save-stale,
  ui/circuit-cable-click: a board placed on an empty bench went unnamed, the project opened again; ui/bench-shape #7588:
  no board kept once its device is taken off). Tests: device-folder (firstDeviceLabelled), mcp-design-only,
  mcp-project-properties, mcp-system-pic24, bench-change-text, server-versions, ui/bench-shape.
