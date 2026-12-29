In detail:

- **The MCP's `edit_circuit` `copy` takes a `label` (#11586)**, the copy's name, as `add` does: a device's folder is named so too. It was
  ignored with no message. A name taken or not valid is refused with the reason, and so is a `label` with several parts (`ids`).
- **A single board copied and its copy named by a `set` in the same call (#11586)** is done; it was refused.
