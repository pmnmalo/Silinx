In short:

- **MCP: a state diagram's Coding Style:** `set_fsm` sets it (`action: style`, 3 processes or 2 processes), as the
  editor's ⋮ menu does, its HDL made again.

In detail:

- **`set_fsm style` (#8642):** a state diagram's ⋮ ▸ *Coding Style* (`3process` / `2process`, `core/fsm.js`
  `FSM_STYLES`) through the MCP server: the diagram written as the editor writes it and its HDL made again; the same
  style again writes nothing; a style not one of the two, a file not a state diagram or not there: refused.
  `core/mcp-parity-surfaces.js` maps the menu's two items to it. Tests: mcp-fsm-style (new, in Verilog and VHDL),
  mcp-parity-surfaces, mcp-actions.
