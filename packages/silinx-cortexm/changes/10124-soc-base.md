In detail:

- **A part's time, pins and node apart from the STM32's (#10124):** `src/soc.js` (a part's time in ps, its peripherals'
  events, its pins) and `src/soc-node.js` (a part as a System's node) are moved from `stm32.js` and `stm32-node.js`, which
  extend them. No behaviour changes. They are for the parts of other makers, the Arduino Uno R4's RA4M1 first.
