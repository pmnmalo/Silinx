In short:

- **Each test bench shows how its last run ended:** in the Simulation tab a mark right after its name says running, done,
  failed or out of date, as the Implementation tab's processes; Simulate Device and Simulate Bench too.

In detail:

- **The state of each simulation's last run (#11307):** one for each device and test bench, so two devices may each have a
  `tb`. Done or failed is the test bench's own result, by the regression's judgement; out of date when a file it uses
  has changed since, the mark's tip naming it; a run the user stops leaves the mark that was there before. The marks are kept with
  the project (`build/simulation.json`). The MCP's `simulate` keeps its runs there too, and `project_info` tells each
  state (`simulationTree`, `simulations`).
