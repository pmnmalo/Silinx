In short:

- **The Simulation tab shows the design's hierarchy:** the device's top and its instances, as in the Design pane, with each
  test bench under the module it tests, not every test bench side by side under the device.

In detail:

- **The Simulation tab's tree, the modules' hierarchy (#8650):** under the device, its modules as the Design pane shows them
  (its top first, each module's instances under it, a module no one instantiates a root), each test bench under the module
  it tests (its unit under test: the instance named `uut` / `dut`, else the highest design module it instantiates;
  `core/sim-hierarchy.js`), one that instantiates no module of the design under the device; a module with no test bench
  still a row; a test bench's row keeps what it instantiates but its unit under test. The same under each FPGA device of a
  multi-device project, and in the MCP's `project_info` (`simulationTree` and its text).
