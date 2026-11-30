In detail:

- **A processor board on its bench keeps its USB serial terminal in Emulate Node (#6587):** since #6494 a bench is no
  node that runs, so a board on its bench (a Board project's, completed by Add Bench, #6539) counted as not alone and
  got no USB terminal. A board has its terminal when no node other than its shield or its bench is beside it
  (core/system-usb-serial.js).
