In short:

- **The Implementation tab shows only the project's tree:** the top module with its constraints file and memory images
  is no longer listed above the tree, and no process tree has a Try it row (a lone FPGA's, a bench's, its devices',
  a processor board's). The files are in the Files view; Try it is in the device's and the bench's menus and on the
  toolbar, an FPGA device's model in Try it Properties…. The tab has no state dot: the Implement button's says how
  the last run went.

In detail:

- **The Implementation tab: the project's tree and its processes alone (#8444, the maintainer's):** the list above the
  tree (the top module's row, the constraints and the memory images under it; `web/js/tasks-flow-files.js`, #4609,
  #4651, #8388) is gone, and so is every Try it row of the Processes: the FPGA tree's (`core/tool-descriptors.js`' `emulate` part,
  `web/js/processes.js` tryProcs), and a bench's, its devices' with an FPGA device's models under it, a processor's
  (`web/js/bench-processes.js`: `sys-try`, `node-try`). Try it is the device's and the bench's rows' menus' and the
  toolbar's; an FPGA device's model the Try it Properties'. The tab's state dot is gone too (`web/js/tasks-impl.js`
  refreshImplTab: its tip its name), the task bar's Implement button's kept. The Design pane and the MCP's tools are
  unchanged.
