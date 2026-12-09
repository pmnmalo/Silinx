In detail:

- **A new file's place read from the bench (#7925):** where Add Source, its Import Files and the MCP's `new_source` and
  `import_source` put a new file follows what the bench holds (no device: the bench's; one FPGA whose sources sit in
  its folder's src/, that FPGA's; else the chosen device's folder), never the project's profile.
