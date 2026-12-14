In short:

- **The Implementation tab shows only the project's tree:** the top module with its constraints file and memory images
  is no longer listed above the tree, and the tree has no Try it row. The files are in the Files view, and Try it is in
  the device's menu and on the toolbar.

In detail:

- **The Implementation tab: the project's tree and its processes alone (#8444, the maintainer's):** the list above the
  tree (the top module's row, the constraints and the memory images under it; `web/js/tasks-flow-files.js`, #4609,
  #4651, #8388) is gone, and so is the FPGA tree's Try it row (`core/tool-descriptors.js`' `emulate` part,
  `web/js/processes.js` tryProcs). A lone FPGA's Try it is its device's menu's and the toolbar's; a bench of several
  devices keeps its own Try it rows. The Design pane and the MCP's tools are unchanged.
