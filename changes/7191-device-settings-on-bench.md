In detail:

- **A single device's settings on its bench part (#7191, part of #7189; the project's format 3):** an FPGA project's top,
  constraints file, language and VHDL standard are kept on its device's part of the bench (a board's or a device's own
  chip's), as a multi-device project's nodes' are, not in silinx.json (`core/device-settings.js`): the local server, the
  browser edition's store, the MCP's tools and the grading read them into the project as before, a save puts them back on
  the part. A project of before keeps them in its silinx.json until its first save, which writes format 3 after keeping a
  version of it (`before-migrate`); an older Silinx opens it read-only (#7190). A description written with no top (a pull,
  an import, a link) leaves its part's. The device's VHDL standard is a setting of its part (`edit_circuit`'s `set`
  `vhdlStandard`). The migration on opening writes a project's description after its files (its settings on its bench's
  part as moved). Tests: device-settings (every project of the repository moved and read back the same; the server's first
  save, its version, the MCP's view and simulation the same, set_top, a pull's description), project-migrations,
  project-store, project-open, doc-format, UI device-settings.
