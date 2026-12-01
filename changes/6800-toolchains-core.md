In detail:

- **The toolchains a device offers, in `core/` (#6800):** Design Properties' and New Project's synthesis tool list
  (`web/js/device-picker.js` `lockSynth`) asks `core/family-profile.js` `toolchainsFor(device, { standalone })` which
  toolchains the device has (Silinx, XST, Vivado, Quartus), its default first and whether the choice is locked, so that
  the server and the MCP tools can ask the same place when the toolchain becomes the project's device's. A move: the
  lists offered are the same, checked on every part of the device database against the old rule.
