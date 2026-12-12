In short:

- **The Board Emulator removed:** every FPGA design runs on its board in Try it. A view saved with a Board Emulator open
  comes back without it.

In detail:

- **The Board Emulator (engine A) removed (#8051, phase 6b):** its view (`openEmulator`), `web/js/emulator.js` and its
  toolbar, side panel, serial terminal and worker, and `core/emulate-remote.js` are gone, with the standalone edition's
  embedded worker and the console's "Board Emulator:" lines and their translations. What Try it, I/O Pin Planning, Verify
  and the exercises share stays (`web/js/emulator-style.js`, `emulator-yosys.js`, the boards' drawings, the LEDs' look,
  the print view). A kept view's `emulator:` document opens nothing; a shared project's follower follows Try it only.
  The docs' screenshots of a board run Try it. A single device's netlist models on its board come back with #8118.
  Start-up: 677 modules (681). Tests updated: emulator-style, emu-boards, standalone, tasks, messages, server-api, the
  translations' samples.
