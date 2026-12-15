In short:

- **Browser edition: no Toolchain Settings:** it runs the Silinx toolchain alone, so there is nothing to set; *About
  Silinx* lists the families it implements, and says that AMD Vivado and Intel Quartus Prime run in the Silinx
  application.
- **Toolchain Settings no longer says "not available" for a supported device**, nor prints "null".

In detail:

- **No Toolchain Settings in the browser edition (#8556):** not in the Settings menu, the Tools menu, the toolbar nor the
  command palette; About Silinx has a Toolchain row there (the Silinx toolchain's families, from the device database,
  and where Vivado and Quartus run), and the Design Summary's tip no longer points at the gear. The local application
  keeps it.
- **Toolchain Settings' status of the project's device (#8557):** the browser edition's toolchain answer has no device
  status, so a Basys2's xc3s250e read "Silinx toolchain for xc3s250e: not available"; with none, the dialog asks the
  project's openStatus, the one Implement reads. Its rows no longer write an empty row as "null".
