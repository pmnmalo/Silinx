In short:

- **An FPGA never runs another device's design as its own:** when its own top module is gone, Try it and Simulate are refused and say why, where they ran
  another device's module of the same name with no message.
- **Rename Folder no longer takes a device's sources away from it:** with several devices, a device's folder has the device's name, changed in its Properties.

In detail:

- **An FPGA whose top module is in another device's folder alone is not run with it (#11645),** as after its folder was renamed or removed by another
  program: Check Bench has an error, and Try it and Simulate are refused with it. Nothing was said, and they ran the other device's module of that name.
- **Rename Folder, and the MCP's `rename_file`, refuse the folder of one of several devices (#11645),** saying to rename the device in its Properties, whose folder goes with
  it. The folder was renamed with no message, and the device was left without its sources.
