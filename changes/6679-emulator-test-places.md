In detail:

- **The Board Emulator's layout test reads places as they are drawn (#6679):** a place's widget of a resource of its own
  (a Starter Kit's BTN_NORTH, the iCEBreaker's LEDG_N) counted as that resource, and what a layout draws beside its
  places (the iCEBreaker's modules on its Pmods) counted with them (`test/web-emulator.test.js`).
