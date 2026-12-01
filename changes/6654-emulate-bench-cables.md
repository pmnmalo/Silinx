In detail:

- **Emulate Bench with every node has the bench's cables (#6654):** run with every node (the Emulation Properties'
  default), or with its bench not open, the System Emulator now has the bench's cables as the System's links
  (core/system-alone.js runningSystem, web/js/system-emu-open.js), a Terminal's too: a terminal joined to a board by a
  cable has its peer again (its Real Board… asks for that board's USB ids).
