In short:

- **The Simulation tab of a processor board's project is no longer empty** when the project is opened after another one.

In detail:

- **A project's processes drawn once it is read (#10174):** since #10093 they were drawn only as its opening began, still
  empty. A project with no module to select and no top module, such as `blinky-arduino`, had nothing else to draw them
  again: its Simulation tab stayed empty, with no Simulate Device.
