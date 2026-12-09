In detail:

- **A file's place read from the bench (#7925):** where each file of a project belongs (a device's folder, the bench's
  own modules, the Library) and its kind of device are read from what the bench holds (`core/bench-devices.js`), never
  from the project's profile: the sources' check, the Design pane's views of a source, and the MCP's checks of a hardware
  view and of a conversion. A project with no device takes its files at the root and its constraints as the bench's.
