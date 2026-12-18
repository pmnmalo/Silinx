In short:

- **The Simulation tab lists only the test benches:** no project's nor device's row above them, and each test bench names
  the module it tests beside its own name (`tb_clock (clock)`), its unit under test under it; a multi-device project lists
  each FPGA's test benches under that FPGA, one level.

In detail:

- **The Simulation tab: the test benches alone, each naming the module it tests (#8875):** a single device's and a Circuit
  project's Simulation tab drop the project's and the device's rows (#7660's) above the list; each test bench's row has
  the module it tests as its meta (`web/js/tasks-sim-rows.js` `benchRows`, from `core/sim-hierarchy.js` `simBenches`); a
  bench of several devices' FPGA device lists its test benches the same way under its row, its modules' hierarchy with
  each test bench under the module it tests (#8650) gone, and with it `simHierarchy`, `simRows` and `deviceRoots`. The
  MCP's `project_info` says each test bench as `tb_clock (test bench of clock)`, a bench of several devices' under each
  device (`simulationTree`'s benches their `device`), and gives a Circuit project's list too.
