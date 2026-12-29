In short:

- **A file saved in a newer format for the first time:** when the version of the project before it cannot be kept (no room, a folder
  that cannot be written), the console says so.

In detail:

- **The version kept before a first save in a newer format, when it cannot be (#10853):** a drawing, a bench or `silinx.json` of an older
  format was saved in the new one with no version of the old and nothing said. The save is still made, and a WARNING line says which
  file and why, in the local server, the MCP tool's result and the browser edition.
