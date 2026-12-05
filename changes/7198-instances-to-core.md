In detail:
- A module's instances as the Design pane lists them moved from web/js/app.js into core/hier-order.js (`instancesOf`, part of #7198: the MCP's project_info will report the modules' uses and the hierarchy with it), as it is; web/js/app.js exports it as before. Test: instances (every example's modules against the function of before).
