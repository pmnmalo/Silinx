In short:

- **A device whose folder was renamed keeps its files where they are:** when the rename of a project's only FPGA was cut short, or its folder was renamed outside
  Silinx, the next opening put the files one folder too deep (`basys2/main/src`). The device now takes its folder's name, and the console says so.

In detail:

- **The opening names a lone device by the folder that has its files (#11712):** told by its constraints file, in `<folder>/constraints/`, with no file left in the
  folder of the device's name. Its part's paths and its drawings' links to their HDL files follow; one version of the project is kept before.
