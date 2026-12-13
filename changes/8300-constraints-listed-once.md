In short:

- **A device's constraints file listed once** in the Design pane, even when the project's settings name it too.

In detail:

- **flowFiles lists each file once (#8300):** a multi-device project whose `silinx.json` names a device's constraints file
  as its own lists it once, the device's (`core/flow-files.js`; the Design pane, Implement's Files page, `project_info`).
