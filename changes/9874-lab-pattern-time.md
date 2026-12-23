In short:

- **Guided labs:** a step whose regular expression never ends no longer freezes Silinx: after 5 seconds the console says that the
  lab, not the project, is what has to be corrected.

In detail:

- **A guided lab's regular expression that backtracks without end is stopped (#9874):** the patterns of one check (a file's
  `contains`, the expected `warnings`, the simulation's `messages`) have 5 seconds together, apart from its simulation's 60. Past
  them the step is not done, with its reason, in English and in Portuguese. The page tries them in a Worker, the MCP server's
  `lab` in a thread, and both answer meanwhile.
