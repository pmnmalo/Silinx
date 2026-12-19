In detail:

- **The System Emulator's FPGA UI tests on a slow runner (#9071, #9073):** the emulation's own "slowed down to keep up" line
  (#7199), which a slow CPU makes it say, is no longer one of the warnings `test/ui/system-emu-fpga.test.js` asserts. That
  line alone is left out, matched as `slowWarning` says it, and every other warning is still asserted exactly. The
  event-driven engine's warning on its serial terminal is waited for, not read once with its ready line.
