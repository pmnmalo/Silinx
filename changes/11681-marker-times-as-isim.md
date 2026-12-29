In short:

- A marker of the waves is at the same time in ISim and in Silinx when one opens the other's wave configuration; it was 1000
  times too early in ISim, and one of ISim's 1000 times too late in Silinx.

In detail:

- **A marker's time in the wave configuration (#11681):** ISim's `.wcfg` has it in femtoseconds, where Silinx wrote and read
  picoseconds. It is now written as ISim has it, with its unit (`15000000fs`), which ISim reads. The files Silinx saved before
  are told from ISim's by their layout, and their markers stay where they were. Silinx 16.1.0 opens a new file without its
  markers.
