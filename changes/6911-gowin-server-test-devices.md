In detail:

- **The Gowin server test's unknown device (#6911):** test/open-flow-gowin-server.test.js expected the message for a device the
  flow does not have to list the GW1NR-9C alone; it now takes the list from `GOWIN_DEVICES` (the GW2AR-18C, the GW2A-18C and the
  GW5A-25A since), so a new Gowin device does not break it again.
