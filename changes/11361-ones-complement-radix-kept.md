In short:

- A bus shown as *Decimal (One's Complement)* in the simulator keeps that radix when the simulation is opened again.

In detail:

- **The one's complement radix is kept in the wave configuration (#11361):** ISim has no such radix, so the `.wcfg` file has it in
  an XML comment in the wave's element, which an XML reader passes over, with no `Radix`, for which ISim shows its default;
  before, it was left out and lost. The MCP's `save_wave_config` and `load_wave_config` take and return it (`c1dec`).
