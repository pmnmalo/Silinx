In detail:

- **The MCP's set_design_properties: one way from Circuit to Board (#6268):** a board (or profile fpga) given to a
  Circuit project goes through Change Mode's plan, as `mode: board` and the interface do: its constraints file is written
  from the board's pins, and the result says the same lines. Before, `board` alone took an older path that named
  `constraints/top.ucf` without writing it. A device, a synthesis tool or a language given to a Circuit project is
  refused, pointing to `mode: board` first (server/mcp-settings.js).
