In detail:

- **A drawing's signal renamed is renamed in the stimuli drawn on its module (#11528):** an input's values, an output's
  expected ones and the clock follow the new name, by the interface and the MCP's `rename_signal`; they were lost.
