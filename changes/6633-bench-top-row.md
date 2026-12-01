In short:

- A System project's Design pane shows its Bench as the top row, its boards under it; View/Edit Bench and Check Bench
  work on the bench, with no System editor opened.

In detail:

- **The Bench a System project's top row (#6633, step 4 of #6590, the bench-only design #6431):** the Design pane's tree,
  as the MCP's `project_info` (core/project-nodes.js `systemTree`), has a System project's bench (`bench/bench.circ.json`)
  as its top, its boards and instruments under it, no System row nor System badge; its menu is the System's (Open, Check
  Bench, Emulate Bench, the System's processes). View/Edit System is View/Edit Bench, opening the bench; a node's row
  opens the bench too. Check Bench checks the project's System without the System editor (web/js/system-open.js
  `checkBench`: the same check, its problems in the console's Errors and Warnings). A project whose System is still an
  old System document keeps its System row and editor until it migrates.
