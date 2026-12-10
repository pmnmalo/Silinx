In short:

- **A device placed again beside another brings its sources back:** an FPGA deleted from a bench of several devices and
  placed again with its folder's name gets its sources and its top back in the interface, as the MCP did.

In detail:

- **The nightly's format-6 failures mended (Fixes #8010, #8011, #8012, #8013, #8014, #8015, #7925):** a device placed
  again beside another device, the bench several devices again, its folder's sources back in the project and its top its
  node's, as a multi-device bench's save and the MCP's `edit_circuit` do (web/js/bench-shape-ui.js; #7570 covered only a
  bench that held none). The UI tests written before format 6 and #7998 mended: a placed device named at once (its board's
  folder, `tangnano4k`, `tangnano4k_vga`, `nano`: ui/tangnano4k, tangnano1k, realdigital-bench, circuit-boards); no
  profile asserted, what the bench holds instead (ui/processor-examples, pico2, processor-board, design-only,
  bench-design-pane: a bench holding no device no System); a new project's empty bench opening on its parts, the second
  Uno's bench drawn as its components for the Cable tool (ui/system-bench-start, system-bench-instruments); adc-pmod's
  Basys2 and its Pmod a single device, its row the board's, its Boards folded at first (ui/design-assembly,
  circuit-parts-fit); a processor board's change read from its bench (ui/device-change-processor); Find in Project
  finding the bench too, which names its top (ui/design-only-messages). Tests: ui/device-delete (#7570: the FPGA placed
  again beside the Uno, its sources and top back).
