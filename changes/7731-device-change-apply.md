In detail:

- **Change… a device's steps written once (#7731):** the order of a change's steps (its new name and folder, the bench,
  its constraints' path and their remap, its drawings' language, a single device's target, a processor board's) was
  written twice, in the interface and in the MCP's change_device. It is one core operation now, over a project store,
  each side's own work in hooks (core/device-change-apply.js; web/js/device-change-ui.js and
  web/js/device-change-mcu-ui.js through the page's store; server/mcp-device-change.js). No change of behaviour.
