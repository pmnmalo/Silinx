In short:

- **Tiny Tapeout (chip):** a reset is connected at the level the design gives it, whatever its name, and Silinx says when it is not
  sure. An active-low reset named `reset`, an active-high one named `rst_n`, or one that goes through a register first could be connected
  the wrong way round, and the chip then never left its reset: look at the reset of a project made before.

In detail:

- **The level of a Tiny Tapeout project's reset is found in the design (#12265):** when no register needs its initial value, Check for a Chip
  looks for no reset, and the export took the level from the port's name. The design is now simulated with the input held at each
  level, and the first clock cycle in which they differ decides (`core/chip-reset-level.js`). The README, the console and the MCP's answer say
  when the level is not shown, when it is not the one the name suggests, and when a port was put on the pin of the other one.
- **Check for a Chip finds the reset's level by its first clock cycles (#12271):** it took the level that leaves the fewest registers unknown,
  which was the wrong one when the reset goes through a register and another register has none. Some designs accepted so are now
  refused, with the register that no reset sets. A reset it is not sure of is said so.
