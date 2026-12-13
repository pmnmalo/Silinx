In detail:

- **A project made with a board and no device takes the board's device (#8241):** `POST /api/projects` with an
  example and another board, or an empty project with a board, gave the example's device (or the default chip) and its
  UCF; it now gives the board's device and its constraints' format, as the MCP's `new_project_from_example` and
  `new_project` do (an iCEBreaker's `top.pcf`). The example's own board keeps its device.
