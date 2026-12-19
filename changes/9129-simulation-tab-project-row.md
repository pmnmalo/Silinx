In short:

- The Simulation tab has the project's row at its top, with the test benches under it; its `[Add]` makes a new test
  bench with the Test Bench Wizard.
- Each test bench's row names the module it tests, as `tb01 : main`, and no longer ends with its own name in brackets.

In detail:

- **The Simulation tab's project row (#9129):** the side panel's Simulation tab is now headed by the project's row, as
  the Design pane and the Implementation tab are (named after the project; a bench's `[Circuit]` badge). The test
  benches are listed under it, and with no test bench the module and model prompts are. Its `[Add]` tag opens the New
  Test Bench wizard (New Source's test bench), and its menu is the empty space's. The same applies with a simulation
  open, in SSim's Instances shown in the tab (`web/js/isim-tree.js`). The MCP's `project_info` reports the project in
  `simulationTree.top`, and its text lists the test benches under the project's line.
- **A test bench's row names the module it tests (#9131):** `tb_clock : clock`, after the test bench's name as an
  instance's row names its module (its meta `(clock)` before); a test bench that tests none shows its name alone. The
  module is the unit under test the simulation's hierarchy finds (`core/sim-hierarchy.js` uutOf). This applies to the
  test benches' list, to SSim's Instances in the tab and to a bench of several devices' FPGA rows. The MCP's text lines
  read `tb_clock : clock (test bench)` (`tb_clock (test bench of clock)` before).
- **No `(module)` after the simulated test bench's row (#9130):** with a simulation open, the test bench's row no longer
  repeats its own name in brackets (`tb01 (tb01)`); its instances' rows keep their module after them.
- The specification (`docs/PROJECT.md`, `docs/UI-GUIDELINES.md`) says the new rows. Tests: tasks-sim-rows,
  sim-hierarchy, mcp-sim-tree, mcp-sim-example; the UI's task-hierarchy (the project's row, its `[Add]` in English and
  Portuguese), tasks, tasks-sim, stimuli and isim-tree.
