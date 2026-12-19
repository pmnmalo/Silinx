In detail:

- **The register map's header written by the MCP as its Header button writes it (#8948):** `related_view` `header`
  writes the map's `.h` where the editor's Header button writes it (the bench's first microcontroller's folder, else
  `firmware/`; an AXI4-Lite map's Zynq node's `ps/`), with its message ("Wrote uno/pwm_regs.h, the header of
  pwm_regs.regs.json.") and its refusal of a map in error ("…: no header written"), where it returned the text alone.
  The place and the messages moved from `web/js/drawings-regs.js` to `core/regmap-header.js` (`regmapHeaderPath`,
  `regmapHeaderToWrite`, and `devicesInFoldersOf`, web/js/design-bench.js's `devicesInFolders`), the interface's and the
  MCP's. Tests: regmap-header, mcp-regmap.
