In detail:

- **The top module after a mode change down, through the MCP (#6264):** Board → Circuit took the project's own HDL out of
  it but left `top` naming a module that had left; the interface fixed it when it reopened the project, the MCP never did
  (Check Syntax: "top module 'top' not found"). `set_design_properties mode` now runs the same step after a change down
  (core/project-entries.js `missingTops`, as remove_from_project does): the view's one root, else none, said as an INFO or
  a WARNING line. Board → Circuit also says that a kept HDL test bench whose unit under test left needs another. Tests:
  mcp-mode (blinky to Circuit: its top speed_ctrl, Check Syntax clean), mode-change.
