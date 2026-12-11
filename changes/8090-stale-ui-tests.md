In detail:

- **Main's stale UI tests mended (#8090):** the Design pane's tests (hierarchy, flow-files, editing, design-system-groups,
  design-system-nodes, bench-rows) expect each device's constraints files as its last rows (#8069); sim-emu's netlist
  test selects its top module by its exact name, not its constraints' row; tangprimer-bench's placed device has no
  `module` (format 6, #7925), as its sibling boards' tests.
