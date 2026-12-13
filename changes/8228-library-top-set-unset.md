In short:

- **A device's Library top:** in a project with several boards, Set as Top Module and Unset as Top Module work on a
  Library module that a device uses as its top, from its row under that device.

In detail:

- **Set / Unset as Top Module of a Library module in a multi-device project (#8228):** the device is its row's (a
  Library module's file is in no device's folder, so it was refused: "is in no board's folder of the bench"); Set lists
  the module in that device's Modules when it did not; with no device given, the one board listing it. The MCP's
  `set_top` and `unset_top` take `node`, the device; the refusals name the devices.
