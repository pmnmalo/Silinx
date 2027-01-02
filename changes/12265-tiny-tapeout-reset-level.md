In short:

- **Tiny Tapeout (chip):** a reset is connected at the level the design gives it, whatever its name. An active-low reset named
  `reset`, or an active-high one named `rst_n`, could be connected the wrong way round, and the chip then never left its
  reset: export again a project made before.

In detail:

- **The level of a Tiny Tapeout project's reset is found in the design (#12265):** when no register needs its initial value, Check for a Chip
  looks for no reset, and the export took the level from the port's name. The design is now simulated with the input held at each
  level (`core/chip-reset-level.js`). When that does not show the level, the name's is still taken, and the README, the console and the
  MCP's answer say that it is a guess; they also say when a port was put on the pin of the other level.
