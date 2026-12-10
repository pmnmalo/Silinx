In detail:

- **A folder only named follows its board (Fixes #8032):** a board placed on a circuit, its folder named and nothing in
  it yet, given another board or a device (Design Properties, `set_design_properties`): its part's label and its
  constraints file follow it (`xc3s250e/constraints/top.ucf`), nothing moved on the disk; it failed (`file 'basys2' not
  found`). `core/device-folder.js` folderForTarget's `empty`, renamedBenchPaths.
