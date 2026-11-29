In detail:

- **The Design pane's view select and the processes splitter removed (#6412):** the ISE style interface's
  Implementation / Simulation radio buttons (`.view-select`, `input[name=view]`) and the splitter between the Design
  pane and the Processes (`#left-split`), hidden in the Silinx interface, are gone from the page with their style rules,
  their listeners (app.js, collab-activity.js) and the label menus.js gave the Implementation one in a design project;
  the view stays the app's state (`setView`, set by the tasks). `#proc-panel` stays (the Implement task's processes).
  Tests: silinx (none in the page, the scripts or the style sheets); UI circuit-modules, design-only-fpga, tasks.
