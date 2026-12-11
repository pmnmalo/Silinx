In short:

- The Design pane shows each device's constraints file under the device, after its modules; double-clicking it opens I/O
  Pin Planning, with its Table, Board and Text views.

In detail:

- **Constraints files in the Design pane (#8069):** a single device project's constraints file, and each FPGA node's of a
  multi-device project, are rows under their device (`web/js/design-constraints.js`). A double-click, or the first item of
  their menu, Open in I/O Pin Planning, opens I/O Pin Planning on the Design page; the rest of the menu is the file's. The
  MCP's `project_info` lists them in `instances`, `{ kind: 'constraints', file }`, last in their device's row. Emulate's
  Files page, which listed them, goes with Emulate (#8051).
