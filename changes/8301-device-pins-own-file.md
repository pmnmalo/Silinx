In short:

- **I/O Pin Planning of a device's constraints file** opens that device's (its top a Library module's too), where it
  warned "Select a top-level module first."; the MCP's `pin_planning` takes the device (`node`).

In detail:

- **A device naming no constraints file: its folder's (#8301):** the FPGA device whose bench part names no `constraints` (a
  second device placed on a bench) owns the constraints file of its folder (`core/bench-constraints.js` constraintsNodeOf,
  nodeConstraintsIn): its row opens its I/O Pin Planning, which records the file as the device's once saved, and
  `check_constraints` checks it against that device. The MCP's `pin_planning` plans a device's pins with `node`, as the
  interface does, and on a bench of several devices with none asks for one.
