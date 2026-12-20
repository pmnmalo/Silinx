In short:

- A project that holds a UVM test bench beside others simulates the others without Accellera's UVM library: faster,
  and in the browser edition without its download.

In detail:

- Simulate, the Check Syntax it starts with, the MCP's `simulate` and each test bench of a regression add Accellera's
  UVM library only when the hierarchy of the top they run uses it, no longer when any source of the project does; the
  sources that use it are left out of the others' runs, as files outside their hierarchy (#9117).
