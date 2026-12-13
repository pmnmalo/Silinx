In short:

- **The Explorer 16/32 on the bench:** its LEDs D3–D10, its buttons S3–S6, its LCD's rows, R6 and the temperature sensor
  are drawn where the board has them, and Try it on the bench lights the LEDs, shows the LCD and lets you press the
  buttons and set R6 and the temperature.

In detail:

- **The Explorer 16/32's own parts on the bench (#8362):** the bench drew only its board and silkscreen names (no LED, no
  button, a blank LCD); its parts (`EXPLORER_PLACES`, `web/js/circuit-draw-explorer.js`) are drawn at their places, 0805
  LEDs and 6 mm buttons in proportion, MCLR's and S7's caps too, and live on the bench's Try it: the LEDs lit by RA0–RA7, the
  LCD's two rows, a button pressed while held and, let go, held until the PIC24 has had it (#5618), R6 and the TC1047A set
  by their − and +.
- **Every board's parts checked on the bench (#8362):** `test/board-drawn-parts.test.js` checks that each LED, switch,
  button and digit of every board's description has a part drawn on the bench; the audit's gaps are its known ones, each
  its issue: the RGB LEDs of nine boards (#8363), the OrangeCrab's and the DE0-CV's reset buttons (#8364), the iCEstick's
  bench drawing (#8365), the micro:bit's, LaunchPads' and Nucleo's parts not live on the bench (#8366).
