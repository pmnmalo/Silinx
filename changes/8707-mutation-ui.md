In short:

- **Mutation Check…:** right-click a test bench in the Simulation tab to see which small changes to its module the bench
  would miss; a verification plan item can ask for a least mutation score.

In detail:

- **Mutation Check… and the plan's mutation score (#8707):** web/js/mutation-run.js, from a test bench's menu: the module
  (the one the bench tests by default) and how many mutants, the report in the console. A plan item's `check.mutation`
  (0 to 100 %) makes the regression run the bench's mutation check on the item's module; the item is done at that score
  or above, its survivors listed below it. The MCP's `mutation` mutates the module the bench tests when none is named;
  Portuguese. Its lines are the Simulation's in the console's filter.
