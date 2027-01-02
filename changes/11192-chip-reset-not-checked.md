In short:

- **A project for a chip whose reset could not be checked to the end** can be exported all the same, when you ask for it: it is
  marked "reset not checked".

In detail:

- **Export for a chip, the reset not checked to the end (#11192):** when Check for a Chip runs out of time, or its simulation does not
  run, Export Project (.zip)…'s LibreLane (chip) and Tiny Tapeout (chip) say why and ask, each time, whether to export all the
  same (Cancel the first choice); the MCP's `export_chip` does with `reset_not_checked: true`, never by default. The project is marked
  in its README, with the reason, and in its Verilog; the console and the MCP's answer (`checked: false`) say so too. A design
  with an error still makes no file.
