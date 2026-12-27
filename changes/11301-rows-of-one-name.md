In short:

- **Several devices each with a module of the same name** (its own `top`, `gate`…): the Design pane's rows, their menus and
  buttons work on the module of the device they are under. They worked on the last device's, in the versions before too:
  another board's file was opened, renamed, removed or checked.

In detail:

- **A row of the Design pane acts on its own device's module when several devices, the bench or the Library have one of that
  name (#11301):** Open and a double-click, I/O Pins, Rename, Duplicate, Remove, Source Properties, Move to, Edit Symbol, the
  three Converts, Check Syntax, Check for a Chip, View RTL Schematic (a tab for each device's), View C Model, Verify, Create
  Test Bench, Simulate and Coverage Report; the main menu's and the toolbar's for the selected row too. The simulation's waves
  are saved beside the test bench simulated, and a page reloaded opens the same device's again.
- **Each device's modules are under it once:** all but the last device's were shown a second time as loose files; the rows
  marked as a module's instances are that module's alone (#11301).
- **Duplicate of a module another device has too** renames the module inside the copy, whichever device it is; the MCP's
  `rename_file` with `copy` the same (#11301).
- **One FPGA alone, a module of its name in the bench or the Library too**: each has its own row and commands; the device's was
  shown as "redefined", and the Library's row was the bench's (#11301).
- **A simulation's tab names its device** when several places have a module of its name, and the test bench's menu in its tree
  (Open, Simulate, Check Syntax, Rename, Remove, Source Properties) is that test bench's (#11301).
- **The check while typing** no longer warns that a module another device has too is "redefined" (#11301).
- **The MCP's `convert_module`, `read_symbol`, `edit_symbol`, `save_wave_config`, `load_wave_config`, `verify`, `mutation`
  and `module_spec`** ask whose a module of
  several devices is, and take it (`node`): they worked on the last device's (#11301).
- **A device's module dropped on the bench when another place has one of its name** is refused, with the reason: a chip has its
  module's name alone, and would be the last device's (#11301).
