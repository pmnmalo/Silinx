In short:

- **A project is what its bench holds:** what a project is (a circuit, a single device, several devices), its board, its
  device and its top are read from its bench, no longer kept in its silinx.json. Taking a device off the bench makes the
  project what the bench then holds: a single device again, or a circuit, its files where they were; a new Multi-device
  project's empty bench is a circuit until its devices are placed. A project of before is written so when it opens, a
  version of it kept first.

In detail:

- **Format 6 of the project's description (Part of #7925):** silinx.json has no `top`, `profile`, `board` nor `device`:
  they are read from bench.circ.json when the project is read and left out when it is written
  (core/device-settings.js projectFromBench / benchFromProject): no device on the bench, a circuit, its top the bench's
  own `module` (kept by the circuit's normal form); one FPGA or chip, a single device, its part's settings; one processor
  board, a single device of that board, its program its part's firmware; several devices or an instrument, a
  multi-device project. In memory the project carries them as before. What the project is follows its bench both ways
  (the maintainer's decision, replacing that of 2026-12-02): a device taken off makes it a single device again, its
  folder and files as they were, the last one a circuit (leftSettings); a multi-device start's empty bench a circuit
  until its devices are placed (the maintainer's decision); a device in a circuit placed on the bench counted as the
  bench's (#7716). A circuit that holds no file takes a processor board or several devices at once (the MCP's
  edit_circuit naming them as a System's nodes from the first operation), a device placed again whose folder holds its
  sources brings them back, and a device with no board is placed as its chip (core/bench-shape.js, core/mode-change.js).
  The MCP's set_design_properties `mode` tests up to a System with one device, or down from one, are skipped: no tool
  reaches them since #6906, and A2c removes `mode`. A project of format 5 or before is written in
  format 6 as it opens (core/project-open.js formatStep: the local server, the browser edition's store, the MCP's first
  tool on it): a version kept first, its bench written before its description; where its description says otherwise than
  its bench, the bench's kept and a WARNING naming what was dropped; a write that fails puts its bench back, with an
  ERROR line. Tests: project-format6 (every shape of format 5, a description that disagrees, a write that fails, the
  local server's device taken off both ways, a description differing only by its version's form written once, its version
  as stored kept once), device-settings (every project of the repository read back the same),
  project-open, project-migrations, doc-format; the specification (PROJECT.md, SYSTEMS.md).
