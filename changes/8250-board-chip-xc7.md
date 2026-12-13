In short:

- **Show inside on the 7-series boards:** the Basys 3, Nexys A7, Arty A7, Cmod A7, Arty S7, Zybo Z7, Arty Z7, Boolean and
  Urbana now show their FPGA wired to their LEDs, switches, buttons, displays, clock and connectors.

In detail:

- **The 7-series boards' chips under Show inside (#8250, part of #8225):** `core/board-chip-xc7.js` holds the Basys 3's,
  Nexys A7's, Arty A7's, Cmod A7's, Arty S7's, Zybo Z7's, Arty Z7's, Boolean's and Urbana's chip places and connection
  points: their clocks, VGA, PS/2 and UART connectors, RGB LEDs, the Arduino shield's headers, the Cmod A7's Pmod, the
  Boolean's and the Urbana's second display. Where a row of LEDs and switches lies under a cross of buttons or displays,
  its wires go down a channel between them, each on a lane of its own (a placed part's lanes may be a function of its
  index, `web/js/circuit-draw-board-chip.js`). Tests: blinky-fpga on each board (its wires, the MCP's line), the channel's
  lanes, `test/ui/board-chip-xc7.test.js` in English and Portuguese.
