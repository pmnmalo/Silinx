In short:

- **Change… a device** that fails halfway (a full disk, a file that cannot be written) leaves the project as it was.

In detail:

- **A device's change is done whole or not at all (#9369):** when one of its writes failed, its bench, its folder's name,
  its constraints, its drawings' HDL and `silinx.json` could be left disagreeing, and the change could not be tried again.
  What was done before the error is now taken back, a renamed folder's name too, the error says so, no Undo step is left,
  and the command can be tried again; the MCP's `change_device` and `set_design_properties` too.
- **A file or a folder sent to the trash whose removal could not be written in `silinx.json` (#9369)** is back in its place.
