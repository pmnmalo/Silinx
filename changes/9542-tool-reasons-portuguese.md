In short:

- **Portuguese:** why a tool cannot be used (arduino-cli, OpenOCD, ISE, Quartus, Vivado, Docker, ssh, MPLAB IPE, XC16…) is said in
  Portuguese in the Portuguese interface.

In detail:

- **The reasons given when a tool is not found, in Portuguese (#9542):** in Toolchain Settings (with how to set the tool up), in a
  process's lines, in the Errors tab and in why a process failed. What a tool itself says stays as it wrote it, and the MCP's
  lines stay in English. A test reads these messages from the code, so a new one with no Portuguese fails.
