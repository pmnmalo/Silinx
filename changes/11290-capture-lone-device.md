In detail:

- **The MCP's `capture_settings` and `capture` take an FPGA alone on its bench by its name (#11290),** as the other tools do: its
  settings and its capture are the project's, as with no name. They refused it, saying that the bench had no device. A name that no
  device has is refused with the same words as in the other tools.
