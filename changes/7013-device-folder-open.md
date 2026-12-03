In short:

- **Each device in its own folder:** a new FPGA project keeps its files in its device's folder (`basys2/src`,
  `basys2/constraints`), and a project of before moves into it when it opens, a version of it kept first and the
  console saying so.

In detail:

- **A single device's project moved into its device's folder as it opens (#7013, part of #6906's phase 3):** its files
  at its root (`src/`, `sim/`, `constraints/`) moved into the folder named by its board (`basys2/`), its list,
  constraints and drawings' links following and its bench's part named by the folder; one version of it as it was kept
  first (`before-migrate`; an older silinx.json's own version, before anything moved), the console's line once, in
  English and Portuguese; the local server, the MCP's tools and the browser edition alike. A project not trusted, a
  circuit, a multi-device project and a processor board's are left as they are. A new FPGA project, New Project's and
  the MCP's `new_project`, is made in its device's folder, its bench's part named by it. Until the tests and examples
  move to the new layout, it is the product's alone (`bin/silinx.js` sets `SILINX_DEVICE_FOLDERS`; the tests of before
  run with it off).
