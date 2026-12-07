In detail:

- **The MCP's `circuit_parts` and the bare chips (Fixes #7730):** the chips the Parts panel's Chips group lists
  (`chip:<part>-<package>`, the FPGAs' and the microcontrollers', #7658, #7662) are found by its `query` (a line each: its
  title and its pins' count; `xc3s250e`, `atmega328p`, `msp430 pdip20`), named in one line of its whole list, after the library's parts (its data's
  `chips` every one) and described by `type` (a microcontroller's chip its pins, their tables loaded first). Tests:
  mcp-circuit-parts-chips (new); the AI guide (ai-mcp.md) names them.
