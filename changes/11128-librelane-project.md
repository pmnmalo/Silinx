In short:

- **A project for a chip:** Export Project (.zip)… has **LibreLane (chip)**: one module of the design as a project that LibreLane, a free
  program, makes the layout of a chip from.

In detail:

- **A module exported for LibreLane (#11128):** Export Project (.zip)…'s Software row has LibreLane (chip), with the top module, the clock's
  period and the process (SKY130), and the MCP has `export_chip` (the `verify` set). Check Syntax and Check for a Chip run first; an
  error, a reset not checked to the end, several clocks, a clock in a bus, or a module's or a clock's name that is not of letters,
  digits and _ alone make no file. The .zip has the design as one flat Verilog module, LibreLane's settings, timing constraints with the reason of each, and a README with the command, the reset and the check's messages. A project with no device has the
  row too, with Silinx and LibreLane (chip).
