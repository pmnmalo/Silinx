In detail:

- **A test of the MCP's try_it on a netlist model runs the model it writes (#10064):** it writes the build's record too, so
  that the model with a cell that has no model is up to date, not made again before the run (#9827).
