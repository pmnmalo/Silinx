In detail:

- **Remove from Project in a project with no device names no use of its top (#7958):** its bench's own top is no device's,
  and its warning said "lights is used 2 times: as design's top, as null's top"; neither the bench's own node nor a single
  device with no folder of its own counts as a device's top now (core/module-uses.js deviceTops, core/module-remove.js
  benchUses), in the Design pane, the Modules view and the MCP's remove_from_project alike.
