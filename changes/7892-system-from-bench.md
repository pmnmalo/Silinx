In detail:

- **A project's one node read from its bench (#7892):** the System of a project that is not multi-device has a design
  node when its bench holds no device, and its FPGA's node otherwise, whatever its profile says
  (`core/project-system.js`, the bench's text or the devices the project was read with). The kind of device of its files
  (Add Source, Add Copy to Project, the MCP's `new_source` and `import_source`, the sources' check) follows that node, not
  the profile. A circuit given an FPGA on its bench keeps that FPGA's settings on its part, as a single device does.
