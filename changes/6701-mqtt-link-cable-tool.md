In short:

- **MQTT links drawn on the bench:** the Cable tool (and the MCP's `edit_circuit` `cable`) joins a Pico W's MQTT
  interface to the MQTT broker's: an MQTT link, which the broker keeps.

In detail:

- **An MQTT link made as a cable is (#6701, part of #6590):** core/circuit-cables.js `addCable` given a board's MQTT
  interface and a broker's makes an MQTT link, kept by the broker's part (its `links`, as the migration writes them),
  no cable; refused between two boards' MQTT interfaces ("an MQTT link joins a board's MQTT interface to an MQTT
  broker's"), a board's once. The Cable tool offers the MQTT interfaces; `edit_circuit`'s `cable` says "an MQTT link";
  `delete` deletes one as any item (core/circuit-edit.js); the bench's check counts a board on a link as joined. Tests:
  circuit-cables (core), mcp-system-mqtt (the links made by `edit_circuit`, no longer written by hand), UI
  circuit-cables (the Cable tool, Portuguese).
