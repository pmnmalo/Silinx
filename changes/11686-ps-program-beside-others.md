In short:

- **A Zynq's C program from Add Source, beside other devices too:** PS Program (Zynq) is now offered for a Zynq board that
  shares its bench with other devices, as it was for one alone. The first program you make or
  import is the one the device runs.

In detail:

- **New Source's PS Program (Zynq) for every Zynq device of the bench (#11686)**, from its row's and its PS row's [Add Source]: its
  starter goes to the device's `ps/`, and the first one made is set as the device's PS program in the same command, so one Undo
  takes both back. A later one only adds its file, and a program set already in the device's Properties is never changed.
  Before, beside other devices, it was given in the Properties alone.
- **Import Files into a Zynq's `ps/` follows the same rule (#11686)**: the first `.c` copied is the device's PS program beside
  other devices too, in the same Undo, unless it has one. Before, it was set for a Zynq alone only.
- **Undo of a lone Zynq's first PS program takes its setting back too (#11686)**: before, the file went and the device still
  named it.
- **The MCP's `new_source` `ps` and `import_source` with `ps` do the same (#11686)**, with the device as `node`; a device with no processing system is refused
  by its name.
