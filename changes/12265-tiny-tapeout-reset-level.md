In short:

- **Tiny Tapeout (chip):** the level of a reset is looked for in the design, not in its name alone; when the two disagree Silinx asks for
  the pin, and when it is not sure it says so. An active-low reset named `reset`,
  an active-high one named `rst_n`, or one that goes through a register first could be connected the wrong way round, and the chip then never left its reset: look at the reset of a project made before.

In detail:

- **The level of a Tiny Tapeout project's reset is found in the design (#12265):** when no register needs its initial value, Check for a Chip
  looks for no reset, and the export took the level from the port's name. The design is now simulated with the input held at each
  level (`core/chip-reset-level.js`): a level is the reset's when it holds a register that the other never holds, and not the other way round. When
  it is not the one the name suggests, the window and the MCP's `export_chip` ask for the pin. The README, the console and the MCP's answer say when the level
  is not shown, and when a port was put on the pin of the other one.
- **Check for a Chip says when the level it holds a reset at is not the one the design suggests (#12271):** it takes the level that leaves the fewest registers
  unknown, the wrong one when the reset goes through a register and another register has none, and the project was connected so in silence. It accepts
  and refuses the same designs as before; the export now asks for the pin.
- **A level that the design does not show refuses nothing:** the export goes on with the level it took before, its pin marked "(level not shown)" in the
  window and warned of. A register refused is said to be one that the reset does not set in 40 clock cycles.
