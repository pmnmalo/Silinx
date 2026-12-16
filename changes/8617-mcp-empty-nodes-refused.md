In detail:

- **The MCP refuses no device to run, as the interface does (#8617):** `set_process_properties` given `try_nodes: []` or
  `simulation: { nodes: [] }` is refused with the Try it and Simulation Properties' own message (`core/bench-alone.js`
  runRefusal: "no node of … is chosen to run"), nothing written; `null` runs every device (the choice kept removed), a
  field left out leaves the choice as it was (before: `[]` meant every device).
