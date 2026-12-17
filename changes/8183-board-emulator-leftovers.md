In detail:

- **The Board Emulator's leftovers (#8183):** the lines and texts that still named it say Try it, which runs what they
  describe: the netlist models' console lines ("Post-Synthesis model for Try it, with the design's own generics: …",
  "Synthesizing 'top' with its own generics, for Try it"), set_process_properties' `emulator` ("bb: Try it on top: Watch
  …") and the MCP tools' descriptions; its labels' Portuguese translations ("Board Emulator", "Emulator", its status
  line's zoom) removed; the comments that named its removed modules (web/js/emulator.js, emulator-side.js,
  viewers.js's openEmulator) point at Try it's. Its style (web/js/emulator-style.js), its shared project's document key
  and Try it's console notes were already Try it's only (checked: every selector and pattern is still used).
  `core/emulate-compiled.js` stays, the tests' reference engine.
