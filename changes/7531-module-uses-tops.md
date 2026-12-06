In short:
- A Library module's count (×N) in the Design pane counts every place the project uses it: each device whose top it is, each chip of it on the bench, each instance in another module; its tip names them.

In detail:
- A module's uses count each device whose top it is (#7531, the maintainer's decision: bool the top of two devices and a chip of the bench, ×3): core/module-uses.js moduleUses's `tops` (deviceTops: a System's nodes, a single device's top), one use per device, said `top of F2` in the tip (`topo de F2` in Portuguese) and in the MCP's project_info. The bench's own chips are counted in the Design pane too when its HDL is compiled and no device's top (before, neither through its HDL nor as its circuit's). A device's own top shows ×1 in project_info's modules where it showed ×0.
