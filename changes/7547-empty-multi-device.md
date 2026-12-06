In short:

- A new, empty multi-device project shows one row in the Design pane, the project's with its bench's [Circuit], as it
  does once boards are on it; the console names its devices when it opens, and Open Project says Multi-device.

In detail:

- **An empty multi-device project (#7547):** a bench at the project's root that holds no board yet was no assembly
  (core/project-assembly.js), so the Design pane drew `md1 ▸ md1 [System] ▸ bench ▸ bench [Circuit]`; it is the
  project's top now, as with boards (project_info's `assemblies` too). The console's line as a multi-device project
  opens named the xc3s250e of its silinx.json: it names its devices now (`Project "md1" opened (a multi-device project:
  fpga, uno).`, or `…, no device on its bench yet`), and Open Project's list gives no device of its own and Multi-device
  for its board. Tests: project-assembly, the UI test multi-device-empty (new), in Portuguese.
