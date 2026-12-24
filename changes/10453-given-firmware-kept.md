In short:

- **A `.hex` made elsewhere is no longer lost:** Build and Build All do not write over a board's Firmware made outside Silinx.

In detail:

- **A microcontroller's Firmware made outside Silinx, with source beside it, is never written over (#10453):** the build plan says it
  "given", and Build All, Program, Try it and Simulate use it as it is, where Build and Build All wrote the build of the source over
  it. The device's own Build makes the `.hex` of the folder's `build/`, makes it the Firmware and says in the console that the other
  is left. An `.elf` is treated the same: Build makes its `.hex` the Firmware, where the `.elf` stayed and the `.hex` was not run.
  For every board Silinx builds for, in the browser, on the local server and by the MCP. A `.hex` that Silinx's last build made
  is written again as before.
