In detail:

- **The specification follows the maintainer's decisions of 2026-12-19 (#8964, #8961):** the STM32 boards keep their
  SPI1 and I2C1, which silinx-cortexm does not simulate yet (#9039); in the interface's rules, the Symbol Editor's
  status-line tip is an exception to "No hint line", as the Schematic editor's is (its code follows in #9040), and the
  sentence on the retired `emulator-board.js` is gone.
