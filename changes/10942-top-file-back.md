In detail:

- **Set as Top Module that cannot be written leaves the constraints file as it was (#10942):** a device's constraints file
  renamed after its new top has its old name again when the bench or the project's settings cannot then be written (a full
  disk, a change by another program), in the interface and in the MCP's `set_top`, and the error says that nothing was
  changed, or what could not be put back.
