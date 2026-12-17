In short:

- **Boards with no serial number, or a shared one:** two Arduino clones with a CH340, or two boards whose CP2102 says 0001,
  are now told apart by their USB port: Identify lists both, Show Sign resets the one asked for and This One stores it; a
  serial number two connected boards share is never taken for one of them, said.

In detail:

- **A board's key: its own serial number, else its port (#8487):** `core/bench-usb.js` boardKey; matchBoards takes a
  node's stored key (a serial number, or a port), and one several connected boards share takes none of them, said;
  Identify's candidates have their key (server/board-identify.js; This One stores it), Choose the Board and Use This
  Board too (web/js/bench-program-ui.js); `core/bench-program.js` deviceByKey by the key, and Program refuses a board of a
  shared serial number for a programmer that picks by serial number (JTAG, OpenOCD, mspdebug).
