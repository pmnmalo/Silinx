In short:

- **The bench says what the project has:** the flow (Implement, Emulate, Program, the Toolchain, Design Properties) is
  shown when a device is on the project's bench and hidden when none is, whatever the project started as; taking the last
  device off the bench hides it at once.

In detail:

- **A project's devices read from its bench (#7892):** every project read carries its bench's devices (`onBench`,
  `core/project-devices.js`, never written to silinx.json); "no device on the bench" (no flow, no Toolchain, Design
  Summary or Design Properties, the flow refused by the local server and the MCP) and "exactly one FPGA of its own" (its
  Toolchain and programmer) are asked of them, where the project's profile was (`isDesignOnly` and the interface's
  `designOnly` gone). The messages say "has no device on its bench"; `project_info` and `list_projects` give the
  bench's `devices`; the opened line says "(no device on its bench)".
