In short:

- **An ESP32's real firmware, chosen in the interface:** in an ESP32 DevKitC's Properties, *In Simulate Bench: In QEMU* and its
  flash image; Simulate Bench then runs it in the Espressif's QEMU you installed, on the local server.

In detail:

- **An ESP32 in QEMU in the interface (#9773):** what only the MCP server's `simulate` did. The device's Properties offer In
  QEMU and its Flash image (`web/js/circuit-node-props.js`), kept as `set_process_properties` keeps them. The page's bench is
  joined to the QEMU by a WebSocket of the local server (`server/qemu-socket.js`, `web/js/bench-qemu.js`), opened by its own
  page and token only, its project trusted; what the QEMU sends is held back until the bench takes it, it is paused with the
  run and ended with its tab. The browser edition does not offer it, and warns when a device is set so.
- **A QEMU whose run is over before it answers ends at once (#9773)**, not when its start's 10 s are over.
