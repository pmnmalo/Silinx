In short:

- **Renaming a device:** it keeps its tick and its model in Try it Properties, and its choices in the Simulation
  Properties.

In detail:

- **A device renamed lost its settings (#9826):** silinx.json keeps the Try it Properties' ticks and models and the
  Simulation Properties' ticks, real boards and triggers by the devices' names, and nothing renamed them: a renamed FPGA
  ran on its behavioral model again, and a renamed device was no longer ticked, with nothing said. They follow its new name
  now (`core/project-entries.js` renameDeviceSettings), in the interface, the MCP's `edit_circuit` and `change_device`, a
  board change that renames the device, a lone device's folder renamed and a reserved name corrected as the project opens;
  a rename that fails takes them back. The breakpoints' files and the stimulus file follow a file or a folder renamed or
  moved.
