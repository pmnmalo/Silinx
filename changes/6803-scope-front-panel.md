In short:

- The oscilloscope's keys say what they do: each group's legend over its keys (HORIZONTAL, VERTICAL, TRIG SOURCE,
  SLOPE, TRIG LEVEL, TRIG MODE) and a tip on each key; in the Board Emulator they are no longer black on black. The
  function generator's duty-cycle keys have their DUTY legend and tips too.

In detail:

- **The oscilloscope's front panel (#6803):** web/js/circuit-draw-scope.js draws its controls as a bench scope's:
  a legend printed over each group, each key's tip (an SVG title: what it changes, and by how much), the trigger mode's
  key in the interface's language (AUTO, NORMAL, SINGLE / ÚNICO), the title's CH1 and CH2 in their probes' colours,
  each channel's measurement line shown with dashes before anything is measured (the empty space under the panel),
  the cursors' readout on the screen, as a real scope shows it, and the measurement lines inside the case (7.2 px:
  "Vavg" was cut at its right edge). The keys have the instrument's own colours (web/css/circuit-editor.css): the Board
  Emulator's box has none of the editor's theme variables, so its keys and their labels were drawn black. The Board
  Emulator's scope is redrawn when the language changes, even paused. The function generator's − and + of its duty
  cycle: its DUTY legend and their tips (web/js/circuit-draw-bench.js). The Parts panel's previews leave out the new
  legends. Portuguese in web/js/i18n-circuit.js. MCP: edit_circuit sets every key's setting (`tdiv`, `vdiv`,
  `source`, `edge`, `level`, `mode`), each refused out of its range. Tests: UI scope-panel (new: every key's label,
  legend and tip, its colours, each key's effect while trying an RC oscillator, the generator's, Portuguese),
  emu-scope (the keys' colours, legends and tips, Portuguese), mcp-circuit.
