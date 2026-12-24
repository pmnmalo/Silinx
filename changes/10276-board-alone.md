In detail:

- **The browser edition: a project made with a board and no device has the board's own device (#10276),** as the local
  server's: an empty project's and an example's copy on another board, in the browser's storage and in a picked folder. It
  had the default chip, the Basys2's. No user could reach it from the interface: New Project gives the device with the
  board. The rule is written once, `core/project-defaults.js` boardsDevice.
