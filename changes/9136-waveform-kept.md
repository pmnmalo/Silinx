In short:

- **A test bench's waveform keeps its waves:** a wave added, removed or changed (its radix, a divider, a group, a
  marker) is saved at once, and the waveform opens again as it was left, the project closed or not.

In detail:

- **SSim's waves saved at each change (#9136):** the wave window of a behavioural simulation writes its configuration to
  the simulated module's own `.wcfg` (next to its file, Save Wave Configuration's default) a moment after each change,
  and at once when it closes; simulating the module again opens with it. Save Wave Configuration replaces that file
  without asking. The MCP's `simulate` returns the signals of the top's saved waves by default (`waves`: the file), and
  `save_wave_config` replaces the top's own file without `overwrite`.
