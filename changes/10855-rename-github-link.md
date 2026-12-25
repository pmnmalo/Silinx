In detail:

- **Rename Project whose GitHub record cannot be moved says so (#10855):** with `SILINX_GIT=github`, the project was renamed and no
  longer a clone, with no message; now a warning, in the console and in the MCP's answer (`warning`). The record is left whole
  under the old name, whichever step of its move failed.
