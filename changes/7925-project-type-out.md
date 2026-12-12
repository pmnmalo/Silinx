In short:

- **Open Project says what each bench holds:** its list names no type of project ("Digital Logic", "Multi-device") but
  what the project's bench holds: no device, its one device's board, or the number of its devices.

In detail:

- **No type of project read (#7925, phase A):** a project is read from its bench alone (`core/project-devices.js`): one
  read without its bench is one FPGA's, the default, and no stored `profile` or `kind` is read but by the migration
  (`describedShape`). A project holding a System document its migration refused is what its bench holds (#8045's reading
  by its profile and `readAsSystem` gone), and so is the page's no-device flag (`web/js/project-kind-flag.js`). Open
  Project's list says what each bench holds (`benchHoldsText`: `no device`, the board, `N devices`; Portuguese too), the
  workspace's and the browser edition's lists reading each project's bench; `DESIGN_ONLY_LABEL` is gone. The refusal of a
  flow with no device says "to implement, try or program it" (no longer emulate).
