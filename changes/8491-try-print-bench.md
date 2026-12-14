In short:
- **Print while Try it runs:** Print now prints the bench as it runs, on one page: its time, the drawing with its boards'
  LEDs and switches as they are, and what Try it's panel shows (its FPGAs' boxes, its terminals). On the bench a
  processor board's free header pin has no menu any more: wire a switch or a button to it.
In detail:
- **Print while Try it runs on a circuit or on the bench (#8491, #8372):** the main toolbar's Print gives one page, fitted
  to the paper and orientation chosen: the time, the drawing as it runs and Try it's panel, without its commands
  (`web/js/circuit-print-run.js`, the circuit editor's `printView`); stopped, the drawing's print as before.
- **A processor board's free header pin on the bench (#5885, #8491):** no menu (Not driven, Held at 0 or 1, Push button),
  the maintainer's decision; the MCP and the stimulus files still drive it. system-emu-usb's USB terminal tests run on
  the bench's Try it, its pin-menu tests retired.
