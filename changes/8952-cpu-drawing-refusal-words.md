In detail:

- **The MCP refuses a source on a microcontroller with the guard's words (#8952):** `new_source` and `write_file` say
  "pic/blk.sch.json: a schematic is not a source of a PIC24: it takes .c, .h, .s, .asm, .hex, state diagrams, ASM
  charts, Petri nets and truth tables", as Import Files, the moves and docs/PROJECT.md say it (`core/source-guard.js`),
  where they said "A schematic is hardware: it cannot run on a CPU…" or "Module (HDL): not a source of a PIC24", with no
  word of what the device takes. The bench's and an FPGA's refusals of a type keep their words. Tests: mcp-cpu-drawing,
  mcp-source-guard, mcp-system-folders.
