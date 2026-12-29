In short:

- **Run Regression with several devices:** it runs every device's test bench, also when they have the same name. Before, it
  ran one of them and did not mention the others.

In detail:

- **Run Regression runs each device's test bench of a name (#11308):** in the interface and by the MCP's `regression`, each on
  its own device's modules, reported with its device (`passed: tb (aa)`). An item or an escape of the verification plan says
  whose its module and its test bench are (`node`; **Device** in the dialog); not said, it is the only device with its module,
  or the check does not run and says between whom to choose. A regression of some of the plan's items runs the escapes'
  tests too, no longer said back for want of their test bench.
