In short:

- **A command no longer undoes what another program just changed** in a bench or a drawing (Set as Top Module, Delete and
  Change… of a device, I/O Pin Planning, Build).

In detail:

- **Commands that rewrite a drawing's file write over its text as it is on the disk (#9394):** a device's Set / Unset as Top
  Module, its Delete and its Change… (an FPGA's, a processor board's), I/O Pin Planning's file recorded on the bench and the
  browser edition's Build, which sets a device's firmware, wrote the bench from the copy the page held: a change another
  program had just made was lost. They read it again now; Delete and Change… are refused, saying so, when the device is not
  there any more or is another one.
- **What Silinx puts right itself as it reads a project (#9394)** (a drawing's link to its HDL file made or removed, the old
  pins of a bench moved into its constraints files) leaves a drawing changed meanwhile as it is, for the next reading, or
  keeps the change.
