In short:

- **MCP server**: `simulate` no longer fails when the saved waves have a signal of a generate.

In detail:

- **MCP server: the saved waves' names (#11367):** `simulate`, which returns the signals of the top's own wave configuration by default, stopped with "no signal 'g[0]/t'" when one was in a generate. `load_wave_config` returned that name too. Both now give the name that `simulate` takes, `g[0].t`: `/` comes only after an instance.
