In short:

- **The bench kept:** Delete File… on `bench.circ.json` is refused while its FPGA holds the project's board, device and
  settings (they would go with it): take the device off the bench first.

In detail:

- **Deleting a single device's bench refused (#7923):** `core/device-settings.js` `benchDeleteRefusal`; the local
  server's delete (REST and the MCP's `delete_file`) and the browser edition's store refuse it (409), the file and the
  project's board kept; a bench with no device is deleted as before. Decided at night: the issue's first option.
