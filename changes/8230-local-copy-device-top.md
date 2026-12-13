In short:

- **Make Local Copy of a device's Library top:** the device's top becomes its copy, so the device no longer builds the
  Library's module; the other devices keep it.

In detail:

- **Make Local Copy detaches a device's top (#8230):** the device's top module follows its copy (before, it stayed the
  Library module); the copy goes in the device's `src/` when none of its sources is at its folder's top, and a device
  with no folder yet (its modules all the Library's) gets one (before: "no device with a folder"). The MCP's
  `make_local_copy` the same, its `top`.
