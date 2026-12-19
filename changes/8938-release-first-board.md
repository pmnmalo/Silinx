In short:

- **A first board in a release:** a Circuit project's bench takes its first board in a release, as the Parts panel
  offers it; only a second device waits for the development build.

In detail:

- **A release's first board (#8938):** `addPart` (`core/circuit-edit.js`) and the parts' list (`core/circuit-parts.js`
  partsList, the MCP's `circuit_parts`) no longer refuse and hide every board outside the development build; a second
  device is refused by `core/mode-parts.js` partRefusal (the Parts panel and `edit_circuit` alike, #6906), an instrument
  (a terminal, an MQTT broker) is still refused.
